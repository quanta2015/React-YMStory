import React from "react";
import {Checkbox, Empty, Pagination, Spin} from "antd";

// Header and data rows use the same CSS Grid tracks from .score-grid.
// Column sizing lives in CSS; the renderer only handles data and selection.
export default function AdminScoresGrid({columns, dataSource, loading, rowSelection, pagination}) {
  const labels=["学校","班级","个人排名","班级排名","姓名","用户名","作品名称","状态","总分","详情","递交时间","操作"];
  const selectedKeys=new Set(rowSelection.selectedRowKeys);
  const eligible=dataSource.filter(row=>!rowSelection.getCheckboxProps(row).disabled);
  const selected=eligible.filter(row=>selectedKeys.has(row.student_id));
  const selectRows=rows=>rowSelection.onChange(rows.map(row=>row.student_id),rows);
  return <div className="admin-scores-table score-grid-table">
    <Spin spinning={loading} wrapperClassName="score-grid-spin">
      <div role="table" aria-label="学生成绩" aria-busy={loading}
        aria-rowcount={pagination.total+1} aria-colcount={columns.length+1} className="score-grid">
        <div role="rowgroup" className="score-grid-header">
          <div role="row" className="score-grid-row">
            <div role="columnheader" className="score-grid-cell score-grid-select">
              <Checkbox aria-label="全选本页可操作记录" disabled={!eligible.length}
                checked={eligible.length>0 && selected.length===eligible.length}
                indeterminate={selected.length>0 && selected.length<eligible.length}
                onChange={event=>selectRows(event.target.checked?eligible:[])}/>
            </div>
            {columns.map((column,index)=><div role="columnheader" className="score-grid-cell"
              key={column.dataIndex||index}>{column.title}</div>)}
          </div>
        </div>
        <div role="rowgroup" className="score-grid-body">
          {!dataSource.length && <div className="score-grid-empty"><Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无符合条件的成绩"/></div>}
          {dataSource.map((row,index)=><div role="row" className="score-grid-row"
            key={row.student_id} aria-rowindex={(pagination.current-1)*pagination.pageSize+index+2}>
            <div role="cell" className="score-grid-cell score-grid-select">
              <Checkbox aria-label={"选择"+row.real_name} checked={selectedKeys.has(row.student_id)}
                disabled={rowSelection.getCheckboxProps(row).disabled}
                onChange={event=>selectRows(eligible.filter(item=>item.student_id===row.student_id
                  ? event.target.checked : selectedKeys.has(item.student_id)))}/>
            </div>
            {columns.map((column,columnIndex)=>{
              const value=row[column.dataIndex];
              const content=column.render ? column.render(value,row,index) : value;
              return <div role="cell" className="score-grid-cell" key={column.dataIndex||columnIndex}
                data-label={labels[columnIndex]}
                title={typeof content==="string"||typeof content==="number"?String(content):undefined}>
                {content ?? "-"}
              </div>;
            })}
          </div>)}
        </div>
      </div>
    </Spin>
    <div className="score-grid-footer">
      <Pagination {...pagination} size="small"/>
    </div>
  </div>;
}
