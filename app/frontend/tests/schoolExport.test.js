import test from "node:test";
import assert from "node:assert/strict";
import { CFB, utils, read, write } from "xlsx/xlsx.mjs";
import { exportAllSchools, exportFiltered } from "../src/utils/schoolExport.js";

const headers = ["学校","年级","班级","班主任","班级排名","姓名","用户名","作品名称","总分","个人排名（全校）"];
function workbook(rows) {
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.aoa_to_sheet(rows), "示例小学");
  return write(book, { type: "array", bookType: "xlsx" });
}

function formatSchoolExport(data) {
  return exportAllSchools({get: async url => url === "/admin/classes"
    ? {data:{classes:[{school_id: 1, school_name:"示例小学"}]}} : {data}});
}

test("preserves scores, includes ties and small classes, fits sheets independently", async () => {
  const data = [headers, ...[1,2,3,4,5,5,7,"-",1].map((rank,i) => [
    "示例小学",3,i === 8 ? "二班" : "一班","王老师",rank,"学生"+i,"00"+i,
    rank === 7 ? "中文作品ABC123" : "故事", rank === "-" ? "" : 100-rank,rank
  ])];
  const blob = await formatSchoolExport(workbook(data));
  const archive = CFB.read(new Uint8Array(await blob.arrayBuffer()), { type: "array" });
  const xml = new TextDecoder().decode(CFB.find(archive, "/xl/styles.xml").content);
  assert.match(xml, /<alignment horizontal="center" vertical="center"/);
  const result = read(await blob.arrayBuffer(), { cellStyles: true });
  assert.deepEqual(result.SheetNames, ["示例小学","示例小学-选手名单"]);
  const full = result.Sheets["示例小学"];
  const list = result.Sheets["示例小学-选手名单"];
  assert.deepEqual(utils.sheet_to_json(full,{header:1}),data);
  assert.deepEqual(utils.sheet_to_json(list).map(r=>r.用户名),["000","001","002","003","004","005","008"]);
  assert.equal(full["!cols"][7].wch,16);
  assert.equal(list["!cols"][5].wch,10);
});

test("empty results retain both headers",async()=>{
  const blob=await formatSchoolExport(workbook([headers]));
  assert.equal(read(await blob.arrayBuffer()).Sheets["示例小学-选手名单"]["!ref"], "A1:J1");
});

test("invalid template is rejected",async()=>{
  await assert.rejects(formatSchoolExport(workbook([["学校"]])),/缺少/);
});

test("one click loads each school once, keeps scores separate and styles every sheet", async()=>{
  const classes = ["甲/小学","甲/小学","乙小学","甲:小学"].map((school_name,i)=>({
    school_name, school_id: [1,1,2,3][i]
  }));
  const calls=[];
  const file=await exportAllSchools({get:async(url, options)=>{
    if(url==="/admin/classes") return {data:{classes}};
    calls.push(options.params);
    const id=options.params.schoolId;
    return {data:workbook([headers,["学校"+id,1,"班","","1","姓名"+id,"0001","",99,1]])};
  }});
  assert.deepEqual(calls,[1,2,3].map(schoolId=>({scope:"school",schoolId})));
  const bytes=await file.arrayBuffer();
  const book=read(bytes);
  assert.deepEqual(book.SheetNames,["甲-小学","甲-小学-选手名单","乙小学","乙小学-选手名单","甲-小学 (2)","甲-小学-选手名单 (2)"]);
  const zip=CFB.read(new Uint8Array(bytes),{type:"array"});
  const xml=path=>new TextDecoder().decode(CFB.find(zip,path).content);
  assert.match(xml("/xl/styles.xml"),/<b\/>/);
  assert.match(xml("/xl/styles.xml"),/FFDDEEFF/);
  book.SheetNames.forEach((name,i)=>{
    assert.equal(book.Sheets[name].A2.v,"学校"+(1+Math.floor(i/2)));
    const sheet=xml("/xl/worksheets/sheet"+(i+1)+".xml");
    assert.equal(sheet.match(/ s="2"/g).length,10);
    assert.equal(sheet.match(/ s="1"/g).length,10);
  });
});

test("filtered export does not request other schools",async()=>{
  const file=await exportFiltered({get:async(url,{params})=>{
    assert.equal(url,"/admin/scores/export");
    assert.deepEqual(params,{student:"甲"});
    return {data:workbook([headers])};
  }},{student:"甲"});
  assert.deepEqual(read(await file.arrayBuffer()).SheetNames,["故事评分成绩"]);
});
