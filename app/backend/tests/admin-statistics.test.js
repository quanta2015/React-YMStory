"use strict";
const {test,before,after,beforeEach}=require("node:test");
const assert=require("node:assert/strict");
const express=require("express");
const {db,setupTestDb,resetTestDb,teardownTestDb}=require("./helpers/testDb");
const {signToken}=require("../middleware/auth");
const {queryClassStatistics}=require("../services/classStatisticsService");
const {exportAdminScores,deleteTeacher,queryAdminScores}=require("../services/adminService");
const {readWorkbookRows}=require("../utils/excelUtil");
const router=require("../routes/admin");
let server,url,users;
before(async()=>{
  await setupTestDb();
  const app=express();app.use(express.json());app.use("/admin",router);
  app.use((e,_req,res,_next)=>res.status(e.statusCode||500).json({message:e.message}));
  await new Promise(resolve=>{server=app.listen(0,"127.0.0.1",()=>{url="http://127.0.0.1:"+server.address().port;resolve();});});
});
after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));await teardownTestDb();});
beforeEach(async()=>{
  await resetTestDb();
  await db.query("INSERT INTO story_schools(id,name) VALUES(2,'第二学校')");
  for(const [id,school,grade,cls] of [[1,1,3,1],[2,1,3,2],[3,1,3,3],[4,2,3,1],[5,1,4,1]]) {
    await db.query("INSERT INTO story_classes(id,school_id,school_name,grade,class_no,class_key,class_name) VALUES(?,?,?,?,?,?,?)",
      [id,school,school===1?"默认学校":"第二学校",grade,cls,grade+"-"+cls,grade+"年级"+cls+"班"]);
  }
  for(const [id,role,school,cls,status] of [[1,"admin",1,null,0],[2,"teacher",1,null,0],[3,"student",1,1,0],[4,"student",1,1,0],[5,"student",1,2,0],[6,"student",2,1,0],[7,"student",1,1,1]]) {
    await db.query("INSERT INTO story_users(id,school_id,school_name,real_name,username,password_hash,role,grade,class_no,status) VALUES(?,?,?,?,?,'unused',?,3,?,?)",
      [id,school,school===1?"默认学校":"第二学校","测试"+id,"test"+id,role,cls,status]);
  }
  await db.query("INSERT INTO story_teacher_classes(teacher_id,class_id) VALUES(2,1),(2,2)");
  for(const [id,student,score,status] of [[1,3,90,"completed"],[2,4,null,"pending"],[3,5,90,"completed"],[4,6,100,"completed"],[5,7,10,"completed"]]) {
    await db.query("INSERT INTO story_submissions(id,student_id,grade,class_no,file_size,original_filename,stored_path,status,total_score) VALUES(?,?,3,1,10, 'test.mp3','test.mp3',?,?)",[id,student,status,score]);
  }
  users=await db.query("SELECT * FROM story_users");
});
test("class aggregates isolate schools, retain empty classes and rank ties without counting incomplete scores",async()=>{
  const {rows}=await queryClassStatistics({schoolId:1,grade:3});
  assert.equal(rows.length,3);
  assert.deepEqual(rows.map(r=>[r.class_id,r.rank,r.average_score,r.student_count,r.scored_count]),[[1,1,90,2,1],[2,1,90,1,1],[3,null,null,0,0]]);
  assert.equal(rows[0].completion_rate,50);
  assert.equal((await queryClassStatistics({schoolId:2})).rows[0].average_score,100);
  assert.equal((await queryClassStatistics({teacherId:2})).rows.length,2);
  await assert.rejects(queryClassStatistics({schoolId:"bad"}),{statusCode:400});
});
test("school export ignores local filters, includes unsubmitted students and orders students within each class",async()=>{
  const {buffer}=await exportAdminScores({scope:"school",schoolId:1,student:"absent",status:"completed",minScore:99});
  const data=readWorkbookRows(buffer);
  assert.equal(data.length,4);
  assert.deepEqual(data.slice(1).map(r=>[r[2],r[4],r[6]]),[["3年级1班",1,"test3"],["3年级1班","-","test4"],["3年级2班",1,"test5"]]);
  await assert.rejects(exportAdminScores({scope:"school"}),{statusCode:400});
  assert.equal((await queryAdminScores({schoolId:2})).total,1);
});
test("teacher deletion requires confirmation and preserves classes, student accounts and scores",async()=>{
  await assert.rejects(deleteTeacher(2,"wrong"),{statusCode:400});
  await assert.rejects(deleteTeacher(1,"test1"),{statusCode:400});
  await assert.rejects(deleteTeacher(3,"test3"),{statusCode:400});
  assert.equal((await db.query("SELECT * FROM story_teacher_classes")).length,2);
  await deleteTeacher(2,"test2");
  assert.equal((await db.query("SELECT * FROM story_users WHERE id=2")).length,0);
  assert.equal((await db.query("SELECT * FROM story_teacher_classes")).length,0);
  assert.equal((await db.query("SELECT * FROM story_classes")).length,5);
  assert.equal((await db.query("SELECT * FROM story_submissions")).length,5);
  await assert.rejects(deleteTeacher(2,"test2"),{statusCode:404});
});
test("statistics and deletion APIs enforce admin role and deleted teachers lose access",async()=>{
  for(const user of users.filter(u=>u.id<=3)) {
    const headers={Authorization:"Bearer "+signToken(user),"Content-Type":"application/json"};
    const res=await fetch(url+"/admin/class-statistics?schoolId=1",{headers});
    assert.equal(res.status,user.role==="admin"?200:403);
    if(user.role!=="admin"){
      assert.equal((await fetch(url+"/admin/teachers/2",{method:"DELETE",headers,body:JSON.stringify({confirmation:"test2"})})).status,403);
    }
  }
  const token=signToken(users.find(u=>u.id===2));
  await deleteTeacher(2,"test2");
  assert.equal((await fetch(url+"/admin/class-statistics",{headers:{Authorization:"Bearer "+token}})).status,401);
});

test("class detail ranks all completed students before pagination, isolates class and retains unscored students last",async()=>{
  const {queryClassRanking}=require("../services/classStatisticsService");
  await db.query("UPDATE story_submissions SET status='completed',total_score=90 WHERE student_id=4");
  const detail=await queryClassRanking(1,{page:1,pageSize:1});
  assert.equal(detail.total,2);
  assert.equal(detail.summary.rank,1);
  assert.equal(detail.rows[0].class_rank,1);
  const second=await queryClassRanking(1,{page:2,pageSize:1});
  assert.equal(second.rows[0].class_rank,1);
  assert.equal(second.rows[0].student_id,4);
  await db.query("UPDATE story_submissions SET status='pending',total_score=NULL WHERE student_id=4");
  const pending=await queryClassRanking(1);
  assert.deepEqual(pending.rows.map(r=>[r.student_id,r.class_rank]),[[3,1],[4,null]]);
  assert.equal((await queryClassRanking(3)).total,0);
  await assert.rejects(queryClassRanking("bad"),{statusCode:400});
  await assert.rejects(queryClassRanking(9999),{statusCode:404});
  await assert.rejects(queryClassRanking(1,{page:0}),{statusCode:400});
});

test("school and class ranks coexist and filters never narrow the ranking population",async()=>{
  await db.query("UPDATE story_submissions SET total_score=95 WHERE student_id=5");
  const result=await queryAdminScores({schoolId:1,classId:1,student:"test3"});
  assert.equal(result.rows[0].class_rank,1);
  assert.equal(result.rows[0].school_rank,2);
  const otherSchool=await queryAdminScores({schoolId:2});
  assert.equal(otherSchool.rows[0].school_rank,1);
  const noSchoolFilter=await queryAdminScores({student:"test3",status:"completed"});
  assert.equal(noSchoolFilter.rows[0].school_rank,2);
  assert.equal(noSchoolFilter.rows[0].class_rank,1);
  const pending=await queryAdminScores({student:"test4"});
  assert.equal(pending.rows[0].school_rank,null);
  assert.equal(pending.rows[0].class_rank,null);
  const exported=readWorkbookRows((await exportAdminScores({scope:"school",schoolId:1})).buffer);
  const personalColumn=exported[0].indexOf("个人排名（全校）");
  assert.ok(personalColumn>=0);
  assert.equal(exported.find(row=>row[6]==="test3")[personalColumn],2);
  assert.equal(exported.find(row=>row[6]==="test3")[4],1);
  for(const user of users.filter(u=>u.id<=3)){
    const res=await fetch(url+"/admin/classes/1/rankings",{headers:{Authorization:"Bearer "+signToken(user)}});
    assert.equal(res.status,user.role==="admin"?200:403);
    if(user.role==="admin") assert.equal((await res.json()).rows[0].student_id,3);
  }
});

test("school ranking applies competition ties across classes without including other schools or disabled accounts",async()=>{
  await db.query("UPDATE story_submissions SET status='completed',total_score=90 WHERE student_id=4");
  const result=await queryAdminScores({schoolId:1,pageSize:100});
  assert.deepEqual(result.rows.map(r=>[r.student_id,r.school_rank,r.class_rank]),[[3,1,1],[4,1,1],[5,1,1]]);
  await db.query("UPDATE story_submissions SET total_score=80 WHERE student_id=5");
  const lower=await queryAdminScores({classId:2,student:"test5"});
  assert.equal(lower.rows[0].school_rank,3);
  assert.equal(lower.rows[0].class_rank,1);
});
