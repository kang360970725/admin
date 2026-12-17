import { recordCards } from "@/utils/recordCards";
import { useIsMobile } from "@/utils/useIsMobile";
import {
  FilterOutlined,
  TableOutlined,
  UnorderedListOutlined,
} from "@ant-design/icons";
import { ProTable } from "@ant-design/pro-components";
import { Button, Drawer } from "antd";
import React, { useMemo, useState } from "react";

// Keep the original search form mounted: its initial values drive ProTable's first request.
function ResponsiveTable(props: React.ComponentProps<typeof ProTable>) {
  const mobile = useIsMobile();
  const [filters, setFilters] = useState(false);
  const [grid, setGrid] = useState(false);
  const { columns, search, searchFormRender } = props;
  const canStack =
    mobile &&
    props.type !== "form" &&
    props.showHeader !== false &&
    !props.rowSelection &&
    !props.expandable &&
    !props.editable &&
    !props.virtual &&
    !!columns &&
    columns.filter((c) => !c.hideInTable).length >= 3 &&
    columns.every((c) => !c.children && !c.rowSpan && !c.colSpan);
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
  const drawer =
    mobile &&
    props.type !== "form" &&
    search !== false &&
    !searchFormRender &&
    search?.filterType !== "light" &&
    columns?.some(
      (c) =>
        c.search !== false &&
        !c.hideInSearch &&
        c.dataIndex &&
        c.valueType !== "option"
    );
  const switchView = canStack ? (
    <Button
      icon={grid ? <UnorderedListOutlined /> : <TableOutlined />}
      onClick={() => setGrid(!grid)}
    >
      {grid ? "卡片" : "表格"}
    </Button>
  ) : null;
  return (
    <>
      {switchView && !drawer && (
        <div className="bc-table-modes">{switchView}</div>
      )}
      <ProTable
        {...props}
        columns={display}
        scroll={cards ? undefined : props.scroll}
        search={
          drawer
            ? {
                ...search,
                span: 24,
                defaultCollapsed: false,
                collapseRender: false,
                layout: "vertical",
              }
            : search
        }
        onSubmit={(values) => {
          props.onSubmit?.(values);
          setFilters(false);
        }}
        searchFormRender={
          drawer
            ? (_, form) => (
                <>
                  <div className="bc-table-modes">
                    <Button
                      type="primary"
                      ghost
                      icon={<FilterOutlined />}
                      onClick={() => setFilters(true)}
                    >
                      筛选条件
                    </Button>
                    {switchView}
                  </div>
                  <Drawer
                    placement="bottom"
                    title="筛选条件"
                    rootClassName="bc-filter-sheet"
                    height="min(82dvh, 680px)"
                    forceRender
                    open={filters}
                    onClose={() => setFilters(false)}
                  >
                    {form}
                  </Drawer>
                </>
              )
            : searchFormRender
        }
      />
    </>
  );
}
// Preserve generic inference at call sites and ProTable.Summary for financial totals.
export const AdminTable = Object.assign(ResponsiveTable, {
  Summary: ProTable.Summary,
}) as typeof ProTable;
