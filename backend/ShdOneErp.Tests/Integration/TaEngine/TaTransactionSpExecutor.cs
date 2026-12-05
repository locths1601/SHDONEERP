using System.Data;
using Dapper;
using Microsoft.Data.SqlClient;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// <see cref="ISpExecutor"/> chạy trên một kết nối + transaction có sẵn (của <see cref="TaGoldenFixture"/>); nhận
/// <see cref="SpParameters"/> như executor thật. Executor thật tự mở kết nối riêng nên không thấy dữ liệu chưa commit của test.
/// </summary>
internal sealed class TaTransactionSpExecutor : ISpExecutor
{
    private readonly SqlConnection _connection;
    private readonly SqlTransaction _transaction;

    public TaTransactionSpExecutor(SqlConnection connection, SqlTransaction transaction)
    {
        _connection = connection;
        _transaction = transaction;
    }

    private static DynamicParameters Parameters(object? parameters)
    {
        if (parameters is not SpParameters call) return new DynamicParameters(parameters);
        var dynamicParameters = new DynamicParameters(call.Values);
        foreach (var (name, ids) in call.GuidLists)
        {
            var table = new DataTable();
            table.Columns.Add("Id", typeof(Guid));
            foreach (var id in ids) table.Rows.Add(id);
            dynamicParameters.Add(name, table.AsTableValuedParameter("dbo.GuidList"));
        }
        return dynamicParameters;
    }

    public async Task<IReadOnlyList<T>> ExecuteStoredProcedureListAsync<T>(string procedureName, object? parameters = null, CancellationToken cancellationToken = default)
        => (await _connection.QueryAsync<T>(procedureName, Parameters(parameters), _transaction, commandType: CommandType.StoredProcedure)).ToList();

    public async Task<TResult> ExecuteStoredProcedureMultipleAsync<TResult>(string procedureName, Func<IMultipleResultReader, Task<TResult>> mapFunc,
        object? parameters = null, CancellationToken cancellationToken = default)
    {
        using var grid = await _connection.QueryMultipleAsync(procedureName, Parameters(parameters), _transaction, commandType: CommandType.StoredProcedure);
        return await mapFunc(new Reader(grid));
    }

    public async Task<PagedResult<T>> ExecuteStoredProcedurePagedAsync<T>(string procedureName, object? parameters = null, string totalCountParamName = "TotalCount",
        CancellationToken cancellationToken = default)
    {
        var dynamicParameters = Parameters(parameters);
        dynamicParameters.Add(totalCountParamName, dbType: DbType.Int32, direction: ParameterDirection.Output);
        var items = (await _connection.QueryAsync<T>(procedureName, dynamicParameters, _transaction, commandType: CommandType.StoredProcedure)).ToList();
        var page = dynamicParameters.ParameterNames.Contains("PageNumber") ? dynamicParameters.Get<int>("PageNumber") : 1;
        var pageSize = dynamicParameters.ParameterNames.Contains("PageSize") ? dynamicParameters.Get<int>("PageSize") : 20;
        return new PagedResult<T>(items, page, pageSize, dynamicParameters.Get<int>(totalCountParamName));
    }

    public Task<T?> ExecuteStoredProcedureSingleAsync<T>(string procedureName, object? parameters = null, CancellationToken cancellationToken = default)
        => throw new NotSupportedException();

    private sealed class Reader : IMultipleResultReader
    {
        private readonly SqlMapper.GridReader _grid;
        public Reader(SqlMapper.GridReader grid) => _grid = grid;
        public async Task<T?> ReadFirstOrDefaultAsync<T>() => await _grid.ReadFirstOrDefaultAsync<T>();
        public async Task<IReadOnlyList<T>> ReadListAsync<T>() => (await _grid.ReadAsync<T>()).ToList();
    }
}
