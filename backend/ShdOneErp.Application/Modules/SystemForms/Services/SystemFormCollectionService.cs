using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.SystemForms.DTOs;
using ShdOneErp.Application.Modules.SystemForms.Interfaces;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Application.Modules.SystemForms.Services;

public class SystemFormCollectionService : ISystemFormCollectionService
{
    private readonly IShdOneErpDbContext _dbContext;

    public SystemFormCollectionService(IShdOneErpDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    public async Task<Result> SaveCustomCollectionRowsAsync(
        string formTargetType,
        Guid recordId,
        string groupCode,
        SaveCustomCollectionRowsRequest request,
        CancellationToken cancellationToken = default)
    {
        var targetType = formTargetType.Trim().ToUpperInvariant();
        var gCode = groupCode.Trim().ToUpperInvariant();

        // 1. Kiểm tra Group trong active published schema
        var formDef = await _dbContext.FormDefinitions
            .Include(x => x.Versions)
            .FirstOrDefaultAsync(x => x.TargetType == targetType, cancellationToken);

        if (formDef is null)
        {
            return Result.Fail("FORM_NOT_FOUND", $"Không tìm thấy biểu mẫu cho '{formTargetType}'.");
        }

        var publishedVersion = formDef.Versions
            .Where(x => x.State == "PUBLISHED")
            .OrderByDescending(x => x.VersionNo)
            .FirstOrDefault();

        if (publishedVersion is null)
        {
            return Result.Fail("FORM_NOT_PUBLISHED", $"Biểu mẫu '{formDef.FormCode}' chưa được xuất bản.");
        }

        var groupDef = await _dbContext.FormRepeatableGroups
            .Include(x => x.Columns)
            .FirstOrDefaultAsync(x => x.FormVersionId == publishedVersion.Id && x.GroupCode == gCode, cancellationToken);

        if (groupDef is null)
        {
            return Result.Fail("GROUP_NOT_FOUND", $"Không tìm thấy nhóm lặp '{groupCode}' trong phiên bản xuất bản.");
        }

        if (groupDef.BindingMode != "CUSTOM_COLLECTION")
        {
            return Result.Fail("INVALID_BINDING_MODE", $"Nhóm lặp '{groupCode}' không phải kiểu CUSTOM_COLLECTION.");
        }

        var colMap = groupDef.Columns.ToDictionary(x => x.ColumnCode, x => x);

        // 2. Xử lý RemovedRowIds
        if (request.RemovedRowIds != null && request.RemovedRowIds.Count > 0)
        {
            var rowsToRemove = await _dbContext.FormCollectionRows
                .Where(x => x.FormTargetType == targetType && x.RecordId == recordId &&
                    x.GroupCode == gCode && request.RemovedRowIds.Contains(x.Id))
                .ToListAsync(cancellationToken);

            foreach (var r in rowsToRemove)
            {
                r.Deactivate();
            }
        }

        // 3. Xử lý Thêm / Sửa Rows
        var existingRows = await _dbContext.FormCollectionRows
            .Include(x => x.CellValues)
            .Where(x => x.FormTargetType == targetType && x.RecordId == recordId &&
                x.GroupCode == gCode && x.IsActive)
            .ToListAsync(cancellationToken);

        var existingRowMap = existingRows.ToDictionary(x => x.Id, x => x);

        foreach (var rowInput in request.Rows)
        {
            FormCollectionRow targetRow;

            if (rowInput.RowId.HasValue && existingRowMap.TryGetValue(rowInput.RowId.Value, out var existingRow))
            {
                targetRow = existingRow;
                targetRow.UpdateOrder(rowInput.RowOrder);
            }
            else
            {
                targetRow = new FormCollectionRow(targetType, recordId, gCode, rowInput.RowOrder);
                _dbContext.FormCollectionRows.Add(targetRow);
            }

            var cellMap = targetRow.CellValues.ToDictionary(x => x.ColumnCode, x => x);

            foreach (var (rawColCode, rawVal) in rowInput.Values)
            {
                var colCode = rawColCode.Trim().ToLowerInvariant();
                if (!colMap.TryGetValue(colCode, out var colDef))
                {
                    continue; // Bỏ qua cột không thuộc schema
                }

                string? stringVal = null;
                decimal? decimalVal = null;
                DateTime? dateVal = null;
                bool? boolVal = null;
                Guid? selectedItemId = null;

                if (rawVal != null)
                {
                    switch (colDef.ColumnType)
                    {
                        case "NUMBER":
                            if (rawVal is JsonElement jeNum && jeNum.ValueKind == JsonValueKind.Number)
                            {
                                decimalVal = jeNum.GetDecimal();
                            }
                            else if (decimal.TryParse(Convert.ToString(rawVal, CultureInfo.InvariantCulture), NumberStyles.Any, CultureInfo.InvariantCulture, out var parsedNum))
                            {
                                decimalVal = parsedNum;
                            }
                            break;

                        case "DATE":
                            var strDate = Convert.ToString(rawVal)?.Trim();
                            if (!string.IsNullOrWhiteSpace(strDate))
                            {
                                if (DateTime.TryParseExact(strDate, new[] { "yyyy-MM-dd", "dd/MM/yyyy", "yyyy/MM/dd", "O" }, CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsedDate))
                                {
                                    dateVal = parsedDate.Date;
                                }
                                else if (DateTime.TryParse(strDate, out var genericDate))
                                {
                                    dateVal = genericDate.Date;
                                }
                            }
                            break;

                        case "BOOLEAN":
                            if (rawVal is JsonElement jeBool && (jeBool.ValueKind == JsonValueKind.True || jeBool.ValueKind == JsonValueKind.False))
                            {
                                boolVal = jeBool.GetBoolean();
                            }
                            else
                            {
                                var s = Convert.ToString(rawVal)?.Trim().ToLowerInvariant();
                                boolVal = s == "true" || s == "1" || s == "yes";
                            }
                            break;

                        case "SELECT":
                            var strItem = Convert.ToString(rawVal)?.Trim();
                            if (!string.IsNullOrWhiteSpace(strItem))
                            {
                                if (Guid.TryParse(strItem, out var parsedGuid))
                                {
                                    selectedItemId = parsedGuid;
                                }
                                else if (colDef.CatalogId.HasValue)
                                {
                                    var matchedItem = await _dbContext.MasterDataItems
                                        .FirstOrDefaultAsync(x => x.CatalogId == colDef.CatalogId.Value &&
                                            (x.Code == strItem || x.Name == strItem), cancellationToken);
                                    if (matchedItem != null)
                                    {
                                        selectedItemId = matchedItem.Id;
                                    }
                                }
                            }
                            break;

                        default: // TEXT
                            stringVal = Convert.ToString(rawVal)?.Trim();
                            break;
                    }
                }

                if (cellMap.TryGetValue(colCode, out var existingCell))
                {
                    existingCell.SetValue(stringVal, decimalVal, dateVal, boolVal, selectedItemId);
                }
                else
                {
                    var newCell = new FormCollectionCellValue(targetRow.Id, colCode, stringVal, decimalVal, dateVal, boolVal, selectedItemId);
                    targetRow.CellValues.Add(newCell);
                }
            }
        }

        await _dbContext.SaveChangesAsync(cancellationToken);
        return Result.Ok();
    }
}
