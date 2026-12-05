<#
.SYNOPSIS
    Thuật toán checksum dùng chung cho SHD OneERP migration runner.

.DESCRIPTION
    Rule 10 §3 yêu cầu `__DbMigrationHistory.Checksum` bảo vệ tính bất biến của migration.
    Vấn đề lịch sử (ISSUE-001): checksum cũ được tính trên **byte thô** của file, nên cùng một
    nội dung SQL lại sinh checksum khác nhau tùy theo cấu hình `core.autocrlf` của máy
    (checkout CRLF vs LF) và theo BOM.

    Hàm số trong file này cung cấp:
      - `Get-MigrationChecksumVariants`: trả về tập checksum của CÙNG MỘT NỘI DUNG dưới các
        encoding hợp lệ (thô trên đĩa, LF, CRLF) — luôn loại BOM UTF-8.
      - `Get-MigrationCanonicalChecksum`: checksum CHUẨN (LF, không BOM) — giá trị được ghi
        vào `__DbMigrationHistory` từ bản này trở đi.

    Quy tắc dùng trong runner: checksum đã lưu được coi là hợp lệ nếu nó khớp BẤT KỲ biến thể
    nào của nội dung file hiện tại ⇒ nội dung migration không đổi. Ngược lại ⇒ vi phạm bất biến.

    BOM UTF-8 (EF BB BF) luôn bị loại bỏ vì `System.IO.File.ReadAllText` cũng tự loại BOM, nên
    checksum cũ vốn đã được tính trên nội dung KHÔNG BOM.
#>

function Get-MigrationContentVariants {
    <#
    .SYNOPSIS
        Trả về các biến thể nội dung (không BOM) của một file migration.
    .PARAMETER Path
        Đường dẫn file .sql
    #>
    [CmdletBinding()]
    param([Parameter(Mandatory = $true)][string]$Path)

    $raw = [System.IO.File]::ReadAllBytes($Path)

    # Loại BOM UTF-8 nếu có (khớp hành vi của File.ReadAllText).
    $offset = 0
    if ($raw.Length -ge 3 -and $raw[0] -eq 0xEF -and $raw[1] -eq 0xBB -and $raw[2] -eq 0xBF) {
        $offset = 3
    }
    $text = [System.Text.Encoding]::UTF8.GetString($raw, $offset, $raw.Length - $offset)

    $lf   = ($text -replace "`r`n", "`n") -replace "`r", "`n"
    $crlf = $lf -replace "`n", "`r`n"

    return [pscustomobject]@{
        Raw    = $text
        LF     = $lf
        CRLF   = $crlf
        HasBom = ($offset -eq 3)
    }
}

function Get-MigrationChecksumSet {
    <#
    .SYNOPSIS
        Trả về HashSet các checksum SHA-256 hợp lệ cho nội dung file (bỏ BOM).
    #>
    [CmdletBinding()]
    param([Parameter(Mandatory = $true)][string]$Path)

    $variants = Get-MigrationContentVariants -Path $Path
    $set = New-Object 'System.Collections.Generic.HashSet[string]'
    foreach ($v in @($variants.Raw, $variants.LF, $variants.CRLF)) {
        $sha = [System.Security.Cryptography.SHA256]::Create()
        $hash = -join ($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($v)) | ForEach-Object { "{0:x2}" -f $_ })
        [void]$set.Add($hash)
    }
    return $set
}

function Get-MigrationCanonicalChecksum {
    <#
    .SYNOPSIS
        Checksum CHUẨN của file migration: SHA-256 trên byte UTF-8 của nội dung đã loại BOM
        và chuẩn hoá line-ending về LF. Ổn định bất kể máy checkout CRLF hay LF.
    #>
    [CmdletBinding()]
    param([Parameter(Mandatory = $true)][string]$Path)

    $variants = Get-MigrationContentVariants -Path $Path
    $sha = [System.Security.Cryptography.SHA256]::Create()
    return -join ($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($variants.LF)) | ForEach-Object { "{0:x2}" -f $_ })
}
