// Keep ProTable's renderers, permissions, search and column visibility intact.
export function recordCards<T>(columns: T[]): T[] {
  return columns.map((column: any) => ({
    ...column,
    onCell: (...args: any[]) => ({
      ...column.onCell?.(...args),
      'data-record-field': typeof column.title === 'string' ? column.title : '',
    }),
  }));
}
