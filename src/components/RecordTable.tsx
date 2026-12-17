import { recordCards } from "@/utils/recordCards";
import { useIsMobile } from "@/utils/useIsMobile";
import { TableOutlined, UnorderedListOutlined } from "@ant-design/icons";
import type { TableProps } from "antd";
import { Button, Table } from "antd";
import { useMemo, useState } from "react";

export function RecordTable<T extends object>(props: TableProps<T>) {
  const mobile = useIsMobile();
  const [grid, setGrid] = useState(false);
  const { columns, dataSource } = props;
  // Selection, grouped headers, nested rows and fixed summaries rely on the original table structure.
  const canStack =
    mobile &&
    props.showHeader !== false &&
    !props.rowSelection &&
    !props.expandable &&
    !props.virtual &&
    !props.summary &&
    !props.components &&
    !!columns &&
    columns.length >= 3 &&
    columns.every(
      (c) =>
        !("children" in c) &&
        typeof c.title === "string" &&
        !c.colSpan &&
        !c.rowSpan
    ) &&
    !dataSource?.some((r) => "children" in r);
  const cards = canStack && !grid;
  const display = useMemo(
    () =>
      cards && columns
        ? recordCards(
            columns.map((c) => ({
              ...c,
              fixed: undefined,
              width: undefined,
              ellipsis: false,
            }))
          )
        : columns,
    [columns, cards]
  );
  return (
    <>
      {canStack && !!dataSource?.length && (
        <div className="bc-table-modes">
          <Button
            icon={grid ? <UnorderedListOutlined /> : <TableOutlined />}
            onClick={() => setGrid(!grid)}
          >
            {grid ? "卡片" : "表格"}
          </Button>
        </div>
      )}
      <Table<T>
        {...props}
        columns={display}
        scroll={cards ? undefined : props.scroll}
      />
    </>
  );
}
