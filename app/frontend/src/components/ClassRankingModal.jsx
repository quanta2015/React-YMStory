import React, {useEffect, useState} from "react";
import {Alert, Modal, Space, Table, Tag} from "antd";
import client, {getErrorMessage} from "../api/client";

const score=value=>value==null?"—":Number(value).toFixed(2);
const statuses={not_submitted:"未提交",pending:"排队中",scoring:"评分中",failed:"评分失败",completed:"已评分"};
export default function ClassRankingModal({classId,onClose}) {
  const [data,setData]=useState(null);
  const [page,setPage]=useState(1);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{setPage(1);setData(null);setError("");},[classId]);
  useEffect(()=>{
    if(!classId)return;
    let active=true;
    setLoading(true);setError("");
    client.get(`/admin/classes/${classId}/rankings`,{params:{page,pageSize:12}})
      .then(res=>{if(active)setData({...res.data,classId});})
      .catch(err=>{if(active){setData(null);setError(getErrorMessage(err,"加载班级排名失败"));}})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[classId,page]);
  const current=data?.classId===classId?data:null;
  return <Modal open={Boolean(classId)} onCancel={onClose} footer={null} destroyOnHidden
    width="min(940px, 96vw)" title={current
      ? current.classInfo.school_name+" · "+current.classInfo.class_name+" · 班级排名详情"
      : "班级排名详情"}>
    {error&&<Alert type="error" message={error} showIcon/>}
    <Space wrap style={{marginBottom:12}}>
      <Tag color="blue">班均排名（本校） {current?.summary?.rank?"第 "+current.summary.rank+" 名":"—"}</Tag>
      <Tag>班均分 {score(current?.summary?.average_score)}</Tag>
      <Tag>已评分 {current?.summary?.scored_count ?? 0} / {current?.total ?? 0} 人</Tag>
    </Space>
    <p className="class-stats-note">按个人成绩从第一名到最后一名排列，同分并列；未评分学生列在末尾，不参与排名。</p>
    <Table size="small" rowKey="student_id" loading={loading} dataSource={current?.rows||[]}
      scroll={{x:650,y:"min(48vh, 430px)"}} pagination={{
        current:page,pageSize:12,total:current?.total||0,showSizeChanger:false,
        onChange:setPage,showTotal:n=>"共 "+n+" 位学生"
      }} columns={[
        {title:"个人班排名",dataIndex:"class_rank",width:100,render:v=>v?"第 "+v+" 名":"—"},
        {title:"姓名",dataIndex:"real_name",width:100},
        {title:"用户名",dataIndex:"username",width:120,ellipsis:true},
        {title:"作品名称",dataIndex:"work_title",ellipsis:true,render:v=>v||"—"},
        {title:"总分",dataIndex:"total_score",width:80,render:(v,r)=>r.status==="completed"?score(v):"—"},
        {title:"状态",dataIndex:"status",width:90,render:v=>statuses[v]||v}
      ]}/>
  </Modal>;
}
