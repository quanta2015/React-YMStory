const {test}=require("node:test");
const assert=require("node:assert/strict");
const {normalizeSchoolName}=require("../utils/schoolUtil");
test("campus full names and spacing map to existing short names without changing other schools",()=>{
  for(const campus of ["双陈","西山"]){
    const short="云会小学"+campus+"校区";
    assert.equal(normalizeSchoolName("杭州市余杭区"+short),short);
    assert.equal(normalizeSchoolName(" 杭州市余杭区 云会小学 "+campus+"校区 "),short);
    assert.equal(normalizeSchoolName(short),short);
  }
  assert.equal(normalizeSchoolName("其他小学"),"其他小学");
  assert.equal(normalizeSchoolName(""),"默认学校");
});
