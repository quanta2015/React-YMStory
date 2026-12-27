import React, {lazy, Suspense, useEffect, useMemo, useRef, useState} from "react";
import { Card, Col, Empty, Row, Select, Space, Spin, Statistic, Table, Tooltip, message} from "antd";
import ClassRankingModal from "./ClassRankingModal";
import useViewportPageSize from "../hooks/useViewportPageSize";
import client, {getErrorMessage} from "../api/client";

const ClassComparisonChart=lazy(()=>import("./ClassComparisonChart"));

const score = value => value == null ? "—" : Number(value).toFixed(2);
export default function ClassStatisticsPanel({classes}) {
  const [schoolId,setSchoolId]=useState();
  const [rankingClassId,setRankingClassId]=useState(null);
  const [grade,setGrade]=useState();
  const [rows,setRows]=useState([]);
  const [loading,setLoading]=useState(false);
  const [page,setPage]=useState(1);
  const {containerRef,pageSize}=useViewportPageSize({rowHeight:68,headerHeight:40,paginationHeight:42,minRows:3,fallback:8});

  const requestId=useRef(0);
  useEffect(()=>{
    const id=++requestId.current;
    setLoading(true);
    setPage(1);
    client.get("/admin/class-statistics",{params:{schoolId,grade}}).then(res=>{
      if(id===requestId.current)setRows(res.data.rows||[]);
    }).catch(error=>{
      if(id===requestId.current){setRows([]);message.error(getErrorMessage(error,"加载班级统计失败"));}
    }).finally(()=>{if(id===requestId.current)setLoading(false);});
    return ()=>{requestId.current++;};
  },[schoolId,grade]);
  useEffect(()=>{setPage(1);},[pageSize]);
  const chartRows=useMemo(()=>rows.slice((page-1)*pageSize,page*pageSize),[rows,page,pageSize]);
  const schools=[...new Map(classes.map(c=>[c.school_id,{value:c.school_id,label:c.school_name}])).values()];
  const total=rows.reduce((n,r)=>n+r.student_count,0);
  const completed=rows.reduce((n,r)=>n+r.scored_count,0);
  return <div className="admin-class-stats">
    <Card className="yh-card" size="small" title="班级统计与排名" extra={<Space wrap>
      <Select aria-label="统计学校" allowClear placeholder="全部学校" style={{width:180}} value={schoolId}
        options={schools} onChange={setSchoolId}/>
      <Select aria-label="统计年级" allowClear placeholder="全部年级" style={{width:130}} value={grade}
        options={[1,2,3,4,5,6].map(value=>({value,label:value+"年级"}))} onChange={setGrade}/>
    </Space>}>
      <Tooltip title="仅统计正常启用的学生。未提交及未完成评分的学生不计入均分，跨年级结果可通过年级筛选查看。">
        <span className="class-stats-note">班均分排名与个人最高分对比 · 点击班级查看全班排名 ⓘ</span>
      </Tooltip>
      <Row gutter={[16,16]} style={{marginTop:8}}>
        <Col xs={12} md={6}><Statistic title="班级数" value={rows.length}/></Col>
        <Col xs={12} md={6}><Statistic title="学生人数" value={total}/></Col>
        <Col xs={12} md={6}><Statistic title="已评分人数" value={completed}/></Col>
        <Col xs={12} md={6}><Statistic title="评分完成率" value={total?completed/total*100:0} precision={1} suffix="%"/></Col>
      </Row>
    </Card>
    <div className="class-stats-grid">
    <Card className="yh-card class-chart-card" size="small" title="班均分与个人最高分（当前页）" loading={loading}>
      {!rows.length ? <Empty description="暂无符合条件的班级"/> :
        <Suspense fallback={<Spin className="class-chart-loading"/>}>
          <ClassComparisonChart rows={chartRows} onSelectClass={setRankingClassId}/>
        </Suspense>}

    </Card>
    <Card className="yh-card class-rank-card" size="small" title="班级排名明细">
      <div ref={containerRef} className="yh-viewport-table">
      <Table rowKey="class_id" size="small" loading={loading} dataSource={rows} tableLayout="fixed" className="class-rank-table"
        pagination={{current:page,pageSize,onChange:setPage,showSizeChanger:false,showTotal:n=>"共 "+n+" 班"}}
        columns={[
          {title:"排名",dataIndex:"rank",width:"6%",render:v=>v?<span title={"第 "+v+" 名"}>{v}</span>:"—"},
          {title:"学校",dataIndex:"school_name",width:"14%",ellipsis:true},
          {title:"班级",dataIndex:"class_name",width:"14%",ellipsis:true,
            render:(name,row)=><button type="button" className="class-ranking-link" title="查看班级排名详情"
              onClick={()=>setRankingClassId(row.class_id)}>{name}</button>},
          {title:"学生数",dataIndex:"student_count"},
          {title:"已提交",dataIndex:"submitted_count"},
          {title:"已评分",dataIndex:"scored_count"},
          {title:"完成率",dataIndex:"completion_rate",width:"15%",render:v=><Tooltip title="评分完成率"><span>{v}%</span></Tooltip>},
          {title:"平均分",dataIndex:"average_score",render:score},
          {title:"最高分",dataIndex:"highest_score",render:score},
          {title:"最低分",dataIndex:"lowest_score",render:score}
        ]}/>
      </div>
    </Card>
    </div>
    <ClassRankingModal classId={rankingClassId} onClose={()=>setRankingClassId(null)}/>
  </div>;
}
