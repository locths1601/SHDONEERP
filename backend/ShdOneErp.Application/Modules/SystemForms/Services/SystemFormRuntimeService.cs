using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.SystemForms.Interfaces;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Application.Modules.SystemForms.Services;

public class SystemFormRuntimeService : ISystemFormRuntimeService
{
    private readonly IShdOneErpDbContext _dbContext;

    public SystemFormRuntimeService(IShdOneErpDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    public async Task<Result> SaveCustomValuesAsync(
        string formTargetType,
        Guid recordId,
        Dictionary<string, object?> values,
        int? schemaVersion = null,
        CancellationToken cancellationToken = default)
    {
        if (values == null || values.Count == 0)
        {
            return Result.Ok();
        }

        var targetType = formTargetType.Trim().ToUpperInvariant();

        // Lấy FormDefinition theo TargetType
        var formDef = await _dbContext.FormDefinitions
            .Include(x => x.Versions)
            .FirstOrDefaultAsync(x => x.TargetType == targetType, cancellationToken);

        if (formDef is null)
        {
            return Result.Fail("FORM_NOT_FOUND", $"Không tìm thấy định nghĩa biểu mẫu cho target '{formTargetType}'.");
        }

        return await SaveValuesCoreAsync(formDef, recordId, values, autoSave: true, cancellationToken);
    }

    public async Task<Result> SaveCustomValuesByFormCodeAsync(
        string formCode,
        Guid recordId,
        Dictionary<string, object?> values,
        bool autoSave = true,
        CancellationToken cancellationToken = default)
    {
        if (values == null || values.Count == 0)
        {
            return Result.Ok();
        }

        var code = (formCode ?? string.Empty).Trim().ToUpperInvariant();
        var formDef = await _dbContext.FormDefinitions
            .Include(x => x.Versions)
            .FirstOrDefaultAsync(x => x.FormCode == code, cancellationToken);

        if (formDef is null)
        {
            return Result.Fail("FORM_NOT_FOUND", $"Không tìm thấy biểu mẫu '{formCode}'.");
        }

        return await SaveValuesCoreAsync(formDef, recordId, values, autoSave, cancellationToken);
    }

    private async Task<Result> SaveValuesCoreAsync(
        FormDefinition formDef,
        Guid recordId,
        Dictionary<string, object?> values,
        bool autoSave,
        CancellationToken cancellationToken)
    {
        // Giá trị lưu theo (TargetType, RecordId, FieldCode): nhiều biểu mẫu cùng TargetType
        // (ví dụ layout theo từng pipeline CRM) dùng chung một kho giá trị.
        var targetType = formDef.TargetType;

        var publishedVersion = formDef.Versions
            .Where(x => x.State == "PUBLISHED")
            .OrderByDescending(x => x.VersionNo)
            .FirstOrDefault();

        if (publishedVersion is null)
        {
            return Result.Fail("FORM_NOT_PUBLISHED", $"Biểu mẫu '{formDef.FormCode}' chưa có phiên bản xuất bản (Published).");
        }

        // Lấy danh sách ID các catalog đang hoạt động
        var activeCatalogIds = await _dbContext.MasterDataCatalogs
            .Where(x => x.IsActive)
            .Select(x => x.Id)
            .ToListAsync(cancellationToken);
        var activeCatalogSet = new HashSet<Guid>(activeCatalogIds);

        // Lấy danh sách fields published (loại bỏ fields gắn với catalog đã ngưng sử dụng)
        var rawPublishedFields = await _dbContext.FormFields
            .Where(x => x.FormVersionId == publishedVersion.Id && x.Visible)
            .ToListAsync(cancellationToken);

        var publishedFields = rawPublishedFields
            .Where(x => !x.CatalogId.HasValue || activeCatalogSet.Contains(x.CatalogId.Value))
            .ToList();

        var fieldMap = publishedFields.ToDictionary(x => x.FieldCode, x => x);

        // Lấy danh sách repeatable groups CUSTOM_COLLECTION published
        var publishedGroups = await _dbContext.FormRepeatableGroups
            .Include(x => x.Columns)
            .Where(x => x.FormVersionId == publishedVersion.Id && x.BindingMode == "CUSTOM_COLLECTION")
            .ToListAsync(cancellationToken);

        var groupMap = publishedGroups.ToDictionary(x => x.GroupCode.ToUpperInvariant(), x => x);

        // Lấy các giá trị hiện có của record
        var existingValues = await _dbContext.FormFieldValues
            .Include(x => x.SelectedItems)
            .Where(x => x.FormTargetType == targetType && x.RecordId == recordId)
            .ToListAsync(cancellationToken);

        var existingValueMap = existingValues.ToDictionary(x => x.FieldCode, x => x);

        foreach (var (rawKey, rawVal) in values)
        {
            var groupCodeCandidate = rawKey.Trim().ToUpperInvariant();
            if (groupMap.TryGetValue(groupCodeCandidate, out var groupDef))
            {
                await SaveCustomCollectionGroupAsync(targetType, recordId, groupDef, rawVal, cancellationToken);
                continue;
            }

            var fieldCode = rawKey.Trim().ToLowerInvariant();
            if (!fieldMap.TryGetValue(fieldCode, out var fieldDef))
            {
                // Bỏ qua field không thuộc schema published
                continue;
            }

            if (fieldDef.ReadOnly)
            {
                // Không cho phép sửa trường ReadOnly qua runtime write
                continue;
            }

            string? stringVal = null;
            decimal? decimalVal = null;
            DateTime? dateVal = null;
            bool? boolVal = null;
            Guid? selectedItemId = null;
            List<Guid> multiselectItemIds = new();

            if (rawVal != null)
            {
                switch (fieldDef.ControlType)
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
                    case "RADIO":
                        var strItem = Convert.ToString(rawVal)?.Trim();
                        if (!string.IsNullOrWhiteSpace(strItem))
                        {
                            if (Guid.TryParse(strItem, out var parsedGuid))
                            {
                                selectedItemId = parsedGuid;
                            }
                            else if (fieldDef.CatalogId.HasValue)
                            {
                                // Tìm theo Code hoặc Name trong MasterDataItems
                                var matchedItem = await _dbContext.MasterDataItems
                                    .FirstOrDefaultAsync(x => x.CatalogId == fieldDef.CatalogId.Value &&
                                        (x.Code == strItem || x.Name == strItem), cancellationToken);
                                if (matchedItem != null)
                                {
                                    selectedItemId = matchedItem.Id;
                                }
                            }
                        }
                        break;

                    case "MULTISELECT":
                        if (rawVal is JsonElement jeArr && jeArr.ValueKind == JsonValueKind.Array)
                        {
                            foreach (var el in jeArr.EnumerateArray())
                            {
                                if (Guid.TryParse(el.GetString(), out var g))
                                    multiselectItemIds.Add(g);
                            }
                        }
                        else if (rawVal is IEnumerable<string> strList)
                        {
                            foreach (var s in strList)
                            {
                                if (Guid.TryParse(s, out var g)) multiselectItemIds.Add(g);
                            }
                        }
                        break;

                    default: // TEXT, TEXTAREA
                        stringVal = Convert.ToString(rawVal)?.Trim();
                        break;
                }
            }

            // Kiểm tra Required nếu có
            if (fieldDef.Required)
            {
                bool isEmpty = stringVal == null && decimalVal == null && dateVal == null && boolVal == null && selectedItemId == null && multiselectItemIds.Count == 0;
                if (isEmpty)
                {
                    return Result.Fail("FIELD_REQUIRED", $"Trường '{fieldDef.Label}' bắt buộc phải nhập dữ liệu.");
                }
            }

            if (existingValueMap.TryGetValue(fieldCode, out var existingVal))
            {
                existingVal.SetValue(stringVal, decimalVal, dateVal, boolVal, selectedItemId);

                // Cập nhật selected items cho multiselect
                if (fieldDef.ControlType == "MULTISELECT")
                {
                    _dbContext.FormFieldSelectedItems.RemoveRange(existingVal.SelectedItems);
                    int order = 1;
                    foreach (var itemId in multiselectItemIds)
                    {
                        existingVal.SelectedItems.Add(new FormFieldSelectedItem(existingVal.Id, itemId, order++));
                    }
                }
            }
            else
            {
                var newVal = new FormFieldValue(targetType, recordId, fieldCode);
                newVal.SetValue(stringVal, decimalVal, dateVal, boolVal, selectedItemId);
                _dbContext.FormFieldValues.Add(newVal);

                if (fieldDef.ControlType == "MULTISELECT")
                {
                    int order = 1;
                    foreach (var itemId in multiselectItemIds)
                    {
                        newVal.SelectedItems.Add(new FormFieldSelectedItem(newVal.Id, itemId, order++));
                    }
                }
            }
        }

        if (autoSave)
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
        }

        return Result.Ok();
    }

    private async Task SaveCustomCollectionGroupAsync(
        string targetType,
        Guid recordId,
        FormRepeatableGroup groupDef,
        object? rawVal,
        CancellationToken cancellationToken)
    {
        var gCode = groupDef.GroupCode.ToUpperInvariant();
        var colMap = groupDef.Columns.ToDictionary(x => x.ColumnCode.ToLowerInvariant(), x => x);

        // Chuyển rawVal sang danh sách các dòng Dictionary<string, object?>
        var rowDictionaries = new List<Dictionary<string, object?>>();

        if (rawVal is JsonElement je && je.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in je.EnumerateArray())
            {
                if (item.ValueKind == JsonValueKind.Object)
                {
                    var dict = new Dictionary<string, object?>();
                    foreach (var prop in item.EnumerateObject())
                    {
                        dict[prop.Name] = prop.Value;
                    }
                    rowDictionaries.Add(dict);
                }
            }
        }
        else if (rawVal is IEnumerable<object> objList)
        {
            foreach (var item in objList)
            {
                if (item is Dictionary<string, object?> d)
                {
                    rowDictionaries.Add(d);
                }
                else if (item is JsonElement itemJe && itemJe.ValueKind == JsonValueKind.Object)
                {
                    var dict = new Dictionary<string, object?>();
                    foreach (var prop in itemJe.EnumerateObject())
                    {
                        dict[prop.Name] = prop.Value;
                    }
                    rowDictionaries.Add(dict);
                }
            }
        }

        // Vô hiệu hóa các dòng cũ của (targetType, recordId, gCode) và ghi danh sách dòng mới theo thứ tự
        var existingRows = await _dbContext.FormCollectionRows
            .Include(x => x.CellValues)
            .Where(x => x.FormTargetType == targetType && x.RecordId == recordId && x.GroupCode == gCode && x.IsActive)
            .ToListAsync(cancellationToken);

        foreach (var oldRow in existingRows)
        {
            oldRow.Deactivate();
        }

        int rowOrder = 1;
        foreach (var rowDict in rowDictionaries)
        {
            var newRow = new FormCollectionRow(targetType, recordId, gCode, rowOrder++);
            _dbContext.FormCollectionRows.Add(newRow);

            foreach (var (rawColCode, cellRawVal) in rowDict)
            {
                var colCode = rawColCode.Trim().ToLowerInvariant();
                if (!colMap.TryGetValue(colCode, out var colDef))
                {
                    continue;
                }

                string? stringVal = null;
                decimal? decimalVal = null;
                DateTime? dateVal = null;
                bool? boolVal = null;
                Guid? selectedItemId = null;

                if (cellRawVal != null)
                {
                    string? rawStr = cellRawVal is JsonElement cellJe
                        ? (cellJe.ValueKind == JsonValueKind.String ? cellJe.GetString() : cellJe.ToString())
                        : Convert.ToString(cellRawVal, CultureInfo.InvariantCulture);

                    switch (colDef.ColumnType.ToUpperInvariant())
                    {
                        case "NUMBER":
                            if (cellRawVal is JsonElement jeNum && jeNum.ValueKind == JsonValueKind.Number)
                            {
                                decimalVal = jeNum.GetDecimal();
                            }
                            else if (decimal.TryParse(rawStr, NumberStyles.Any, CultureInfo.InvariantCulture, out var parsedNum))
                            {
                                decimalVal = parsedNum;
                            }
                            break;

                        case "DATE":
                            var strDate = rawStr?.Trim();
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
                            var s = rawStr?.Trim().ToLowerInvariant();
                            boolVal = s == "true" || s == "1" || s == "yes";
                            break;

                        default: // TEXT, SELECT
                            stringVal = rawStr?.Trim();
                            break;
                    }
                }

                var newCell = new FormCollectionCellValue(newRow.Id, colCode, stringVal, decimalVal, dateVal, boolVal, selectedItemId);
                newRow.CellValues.Add(newCell);
            }
        }
    }

    public async Task<Result> SaveBatchGridValuesAsync(
        string formTargetType,
        List<(Guid recordId, Dictionary<string, object?> values)> batchRecords,
        int? schemaVersion = null,
        CancellationToken cancellationToken = default)
    {
        if (batchRecords == null || batchRecords.Count == 0)
        {
            return Result.Ok();
        }

        foreach (var (recordId, values) in batchRecords)
        {
            if (recordId != Guid.Empty && values != null && values.Count > 0)
            {
                var saveRes = await SaveCustomValuesAsync(formTargetType, recordId, values, schemaVersion, cancellationToken);
                if (!saveRes.Success)
                {
                    return saveRes;
                }
            }
        }

        return Result.Ok();
    }
}
