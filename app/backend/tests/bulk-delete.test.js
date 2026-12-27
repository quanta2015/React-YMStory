const {test}=require("node:test");
const assert=require("node:assert/strict");
const db=require("../config/db");
const {preview,remove,scope}=require("../services/bulkDeleteService");
test("bulk deletion requires explicit scope and confirmation, excludes staff and blocks scoring",async t=>{
  for(const value of [{},{schoolId:1},{schoolId:1,grade:0},{schoolId:1,grade:3,classNo:-1}])
    assert.throws(()=>scope(value));
  const input={schoolId:1,grade:3,classNo:2};
  t.mock.method(db,"query",async(sql,params)=>{
    assert.deepEqual(params,[1,3,2]);
    assert.match(sql,/role='student'/);
    return sql.includes("COUNT")?[{submissions:1}]:[{id:5},{id:6}];
  });
  const p=await preview(input);
  assert.equal(p.count,2);
  let scoring=false, deleted=false;
  t.mock.method(db,"withTransaction",async fn=>fn({execute:async(sql,params)=>{
    if(sql.startsWith("SELECT id")) {assert.match(sql,/FOR UPDATE/);return [[{id:5},{id:6}]];}
    if(sql.startsWith("SELECT status")) return [[{status:scoring?"scoring":"completed"}]];
    assert.match(sql,/DELETE FROM story_users WHERE role='student'/);
    assert.deepEqual(params,[5,6]);deleted=true;return [{affectedRows:2}];
  }}));
  await assert.rejects(remove({...input,fingerprint:p.fingerprint,confirmation:"3"}),/不匹配/);
  assert.equal(deleted,false);
  scoring=true;
  await assert.rejects(remove({...input,fingerprint:p.fingerprint,confirmation:"2"}),/正在评分/);
  assert.equal(deleted,false);
  scoring=false;
  assert.deepEqual(await remove({...input,fingerprint:p.fingerprint,confirmation:"2"}),{deleted:2});
});
