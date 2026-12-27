import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Card,
  Tabs,
  Form,
  Input,
  Select,
  Button,
  Space,
  Tag,
  Popconfirm,
  Popover,
  Typography,
  Tooltip,
  message
} from "antd";
import {
  FilterOutlined,
  DownloadOutlined,
  ReloadOutlined,
  SoundOutlined,
  DeleteOutlined,
  SyncOutlined
} from "@ant-design/icons";
import client, { saveBlob, getErrorMessage } from "../api/client";
import AudioPreviewModal from "../components/AudioPreviewModal";
import AdminScoresGrid from "../components/AdminScoresGrid";
import ClassRankingModal from "../components/ClassRankingModal";
import ClassStatisticsPanel from "../components/ClassStatisticsPanel";
import useViewportPageSize from "../hooks/useViewportPageSize";

const { Text } = Typography;

const STATUS_TAG = {
  not_submitted: <Tag>未提交</Tag>,
  pending: <Tag color="processing">排队中</Tag>,
  scoring: <Tag color="processing">评分中</Tag>,
  completed: <Tag color="success">已评分</Tag>,
  failed: <Tag color="error">评分失败</Tag>
};

export default function AdminScoresPage() {
  const [form] = Form.useForm();
  const [rankingClassId,setRankingClassId]=useState(null);
  const [openFilter,setOpenFilter] = useState(null);
  const filters = Form.useWatch(values => values, {form,preserve:true}) || {};
  const requestId = useRef(0);
  const filterTimer = useRef();
  const schoolId = Form.useWatch("schoolId", {form,preserve:true});
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [selectedSubIds, setSelectedSubIds] = useState([]);
  const [exporting, setExporting] = useState(false);
  const [rescoring, setRescoring] = useState(false);
  const [previewRecord, setPreviewRecord] = useState(null);

  const { containerRef, pageSize } = useViewportPageSize({
    rowHeight: 42,
    headerHeight: 38,
    paginationHeight: 42,
    minRows: 3,
    fallback: 10,
    headerSelector: ".score-grid-header",
    contentSelector: ".score-grid"
  });

  useEffect(() => {
    client.get("/admin/classes")
      .then(res=>setClasses(res.data.classes || []))
      .catch(()=>{});
  }, []);

  const buildFilterParams = useCallback(
    (overridePage, overrideSize) => {
      const vals = form.getFieldsValue(true);
      const params = {
        page: overridePage ?? page,
        pageSize: overrideSize ?? pageSize
      };
      if (vals.schoolId) params.schoolId = vals.schoolId;
      if (vals.classId) params.classId = vals.classId;
      if (vals.student) params.student = vals.student.trim();
      if (vals.status) params.status = vals.status;
      return params;
    },
    [form, page, pageSize]
  );

  const loadScores = useCallback(
    async (nextPage = page, nextSize = pageSize) => {
      const id = ++requestId.current;
      setLoading(true);
      try {
        const res = await client.get("/admin/scores", {
          params: buildFilterParams(nextPage, nextSize)
        });
        if (id !== requestId.current) return;
        setRows(res.data.rows || []);
        setTotal(res.data.total || 0);
        setSelectedSubIds([]);
      } catch (err) {
        if (id === requestId.current) message.error(getErrorMessage(err, "查询成绩失败"));
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [buildFilterParams, page, pageSize]
  );

  useEffect(() => {
    setPage(1);
    loadScores(1, pageSize);
  }, [pageSize]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { clearTimeout(filterTimer.current); requestId.current++; }, []);
  const autoQuery = (changed) => {
    if (Object.hasOwn(changed, "schoolId")) form.setFieldsValue({classId:undefined});
    clearTimeout(filterTimer.current);
    requestId.current++;
    setSelectedSubIds([]);
    filterTimer.current = setTimeout(() => { setPage(1); loadScores(1,pageSize); },
      Object.hasOwn(changed,"student") ? 300 : 0);
  };
  const headerField = (label, field, control) => (
    <Popover trigger="click" placement="topLeft" open={openFilter===field}
      onOpenChange={open=>setOpenFilter(open?field:null)}
      title={label+"筛选"} overlayClassName="admin-header-popover"
      content={<div className={"admin-filter-popup"+(field==="classId"?" is-class-filter":"")}>
        <Form.Item name={field} noStyle>{React.cloneElement(control,{style:{width:"100%"}})}</Form.Item>
        {field==="classId" && filters.classId && <div className="class-filter-full-name">
          {classOptions.find(option=>option.value===filters.classId)?.label}
        </div>}
        <Button type="link" size="small" onClick={()=>{
          form.setFieldsValue({[field]:undefined});autoQuery({[field]:undefined});
        }}>清除此条件</Button>
      </div>}>
      <button type="button" className={"admin-filter-trigger"+(filters[field]?" is-filtered":"")}
        aria-label={label+"筛选"} aria-expanded={openFilter===field}>
        {label}<FilterOutlined />
      </button>
    </Popover>
  );
  const schoolOptions = [...new Map(classes.map(c => [c.school_id,{value:c.school_id,label:c.school_name}])).values()];
  const classOptions = classes.filter(c => !schoolId || Number(c.school_id)===Number(schoolId)).map(c => ({
    value:c.id,label:schoolId ? c.class_name : c.school_name+" · "+c.class_name
  }));

  const handleSearch = () => {
    clearTimeout(filterTimer.current);
    setPage(1);
    loadScores(1, pageSize);
  };

  const handleResetFilters = () => {
    clearTimeout(filterTimer.current);
    form.resetFields();
    setOpenFilter(null);
    setPage(1);
    loadScores(1, pageSize);
  };

  const handleExport = async (allSchools = false) => {
    setExporting(true);
    try {
      const { exportAllSchools, exportFiltered } = await import("../utils/schoolExport");
      if (allSchools) {
        const file = await exportAllSchools(client);
        saveBlob(file, `全部学校成绩及选手名单_${Date.now()}.xlsx`);
      } else {
        const params = buildFilterParams(1, 200);
        delete params.page;
        delete params.pageSize;
        const file = await exportFiltered(client, params);
        saveBlob(file, `故事评分成绩导出_${Date.now()}.xlsx`);
      }
      message.success("成绩导出成功");
    } catch (err) {
      message.error(getErrorMessage(err, "导出失败"));
    } finally {
      setExporting(false);
    }
  };

  const handleBatchRescore = async (ids) => {
    if (!ids.length) {
      message.warning("请先勾选需要重新评分的已提交学生");
      return;
    }
    setRescoring(true);
    try {
      const res = await client.post("/admin/submissions/rescore", { submission_ids: ids });
      message.success(res.data.message || "已加入重新评分队列");
      await loadScores(page, pageSize);
    } catch (err) {
      message.error(getErrorMessage(err, "提交重新评分失败"));
    } finally {
      setRescoring(false);
    }
  };

  const handleResetSubmission = async (submissionId) => {
    try {
      const res = await client.delete(`/admin/submissions/${submissionId}`);
      message.success(res.data.message || "已重置提交资格");
      await loadScores(page, pageSize);
    } catch (err) {
      message.error(getErrorMessage(err, "重置失败"));
    }
  };

  const columns = [
    {title:headerField("学校","schoolId",<Select aria-label="筛选学校" allowClear placeholder="全部学校" options={schoolOptions} />),
      dataIndex:"school_name"},
    {
      title: headerField("班级","classId",<Select aria-label="筛选班级" showSearch optionFilterProp="label" allowClear placeholder="全部班级"
        popupMatchSelectWidth={false} popupClassName="class-filter-options" virtual={false} listHeight={320}
        options={classOptions} />),
      render: (_, r) => r.class_id ? <button type="button" className="class-ranking-link"
        title={(r.class_name || "")+" · 查看班级排名详情"} onClick={()=>setRankingClassId(r.class_id)}>
          {r.class_name || `${r.grade}年级${r.class_no}班`}</button> : (r.class_name || "-")
    },
    {
      title: <Tooltip title="学生在所属学校所有已评分学生中的排名">个人排名</Tooltip>,
      dataIndex: "school_rank",
      render: (rank) => {
        if (!rank) return "-";
        const cls = rank === 1 ? "yh-rank-1" : rank === 2 ? "yh-rank-2" : rank === 3 ? "yh-rank-3" : "yh-rank-other";
        return <span title={`第 ${rank} 名`} className={`yh-rank-pill ${cls}`}>第 {rank} 名</span>;
      }
    },
    {
      title:<Tooltip title="学生在整个班级中的成绩排名">班级排名</Tooltip>,
      dataIndex:"class_rank",
      render:rank=>rank ? <span className={`yh-rank-pill yh-rank-${rank<=3?rank:"other"}`}>第 {rank} 名</span> : <span>—</span>
    },
    { title: headerField("姓名","student",<Input aria-label="搜索学生" allowClear placeholder="输入姓名" onPressEnter={handleSearch}/>), dataIndex: "real_name" },
    { title: "用户名", dataIndex: "username" },
    {
      title: "作品名称",
      dataIndex: "work_title",
      render: (v) => v || "-"
    },
    {
      title: headerField("状态","status",<Select aria-label="筛选评分状态" allowClear placeholder="全部状态" options={[
        {value:"completed",label:"已评分"},{value:"pending",label:"排队评分中"},
        {value:"scoring",label:"系统评分中"},{value:"failed",label:"评分失败"},{value:"not_submitted",label:"未提交"}]}/>),
      dataIndex: "status",
      render: (st, r) =>
        st === "failed" && r.error_message ? (
          <Tooltip title={r.error_message}>{STATUS_TAG[st]}</Tooltip>
        ) : (
          STATUS_TAG[st] || st
        )
    },
    {
      title: "总分",
      dataIndex: "total_score",
      render: (v) =>
        v !== null && v !== undefined ? (
          <span className="yh-serif" style={{ fontWeight: 700, fontSize: 12, whiteSpace:"nowrap", color: "var(--yh-vermilion)" }}>
            {Number(v).toFixed(2)}
          </span>
        ) : (
          "-"
        )
    },
    {
      title: <div className="score-detail-header">
        <Tooltip title="三项为加权后的分项得分，满分分别为50、30、20分，合计为总分"><span>详情</span></Tooltip>
        <div className="admin-score-details">
          <Tooltip title="准确度：发音清晰与准确程度的模型估计，满分50分"><span>准确度</span></Tooltip>
          <Tooltip title="流利度：语速、停顿与连续表达表现，满分30分"><span>流利度</span></Tooltip>
          <Tooltip title="表达：声音起伏（音高与音量变化），满分20分"><span>表达</span></Tooltip>
        </div>
      </div>,
      render: (_, r) => r.total_score != null ? (
        <span className="admin-score-details" title={`准确度 ${r.fyjzd ?? "-"} / 流利度 ${r.fylld ?? "-"} / 表达 ${r.yydc ?? "-"}`}>
          {[r.fyjzd,r.fylld,r.yydc].map((value,index)=><span key={index}>{value ?? "-"}</span>)}
        </span>
      ) : "-"
    },
    {
      title: "递交时间",
      dataIndex:"submitted_at",
      render:value => {
        if (!value) return "-";
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return "-";
        const day=date.toLocaleDateString("zh-CN",{year:"numeric",month:"2-digit",day:"2-digit"});
        const time=date.toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit",hour12:false});
        return <span className="admin-submitted-time" title={day+" "+time}>{day.slice(2).replaceAll("/","-")} {time}</span>;
      }
    },
    {
      title: "操作",
      render: (_, r) =>
        r.submission_id ? (
          <Space size={0} className="admin-row-actions">
            <Tooltip title="试听"><Button type="link" size="small" aria-label="试听" icon={<SoundOutlined />} onClick={()=>setPreviewRecord(r)}/></Tooltip>
            <Tooltip title="重新评分"><Button type="link" size="small" aria-label="重新评分" icon={<SyncOutlined />}
              disabled={r.status==="scoring"} onClick={()=>handleBatchRescore([r.submission_id])}/></Tooltip>
            <Popconfirm title="确定重置该学生的提交资格？"
              description="将删除当前录音与成绩，允许该学生重新上传一次。"
              disabled={r.status==="scoring"} onConfirm={()=>handleResetSubmission(r.submission_id)}>
              <Button type="link" size="small" danger aria-label="重置提交资格" title="重置提交资格"
                icon={<DeleteOutlined />} disabled={r.status==="scoring"}/>
            </Popconfirm>
          </Space>
        ) : (
          <Text type="secondary">未上传</Text>
        )
    }
  ];

  return (
    <div className="yh-viewport-page" style={{ gap: 12 }}>
      <Tabs className="admin-score-tabs" items={[
        {key:"scores",label:"学生成绩",children:(
        <Form form={form} onValuesChange={autoQuery} component="div" size="small" className="admin-score-form">

      <Card
        size="small"
        className="yh-card yh-viewport-card yh-reveal yh-delay-1"
        styles={{
          body: { padding: "10px 16px 6px" }
        }}
        title={
          <span className="yh-serif" style={{ fontWeight: 700, color: "var(--yh-ink)" }}>
            全校学生成绩列表（共 {total} 条）
          </span>
        }
        extra={
          <Space size={8} wrap>
            <Button size="small" icon={<ReloadOutlined />} onClick={handleResetFilters}>重置筛选</Button>
            <Button size="small" icon={<DownloadOutlined />} loading={exporting} onClick={() => handleExport(true)}>一键导出全部学校成绩</Button>
            <Button
              size="small"
              icon={<SyncOutlined />}
              loading={rescoring}
              disabled={!selectedSubIds.length}
              onClick={() => handleBatchRescore(selectedSubIds)}
            >
              批量重新评分 {selectedSubIds.length ? `(${selectedSubIds.length})` : ""}
            </Button>
            <Button size="small" type="primary" icon={<DownloadOutlined />} loading={exporting} onClick={() => handleExport(false)}>
              导出筛选成绩 Excel
            </Button>
          </Space>
        }
      >
        <div ref={containerRef} className="yh-viewport-table">
          <AdminScoresGrid
            loading={loading}
            columns={columns}
            dataSource={rows}
            rowSelection={{
              selectedRowKeys: rows
                .filter((r) => r.submission_id && selectedSubIds.includes(r.submission_id))
                .map((r) => r.student_id),
              onChange: (_keys, selectedRows) => {
                setSelectedSubIds(selectedRows.map((r) => r.submission_id).filter(Boolean));
              },
              getCheckboxProps: (record) => ({
                disabled: !record.submission_id || record.status === "scoring"
              })
            }}
            pagination={{
              current: page,
              pageSize,
              total,
              showSizeChanger: false,
              showTotal: (t) => `共 ${t} 条`,
              onChange: (p) => {
                setPage(p);
                loadScores(p, pageSize);
              }
            }}
          />
        </div>
      </Card>

        </Form>)},
        {key:"statistics",label:"班级统计与排名",children:<ClassStatisticsPanel classes={classes} />}
      ]} />
      <ClassRankingModal classId={rankingClassId} onClose={()=>setRankingClassId(null)}/>
      <AudioPreviewModal
        record={previewRecord}
        open={Boolean(previewRecord)}
        onClose={() => setPreviewRecord(null)}
      />
    </div>
  );
}
