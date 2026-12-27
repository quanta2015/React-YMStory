import { CFB, read, utils, write } from "xlsx/xlsx.mjs";

// Excel 列宽按数字字符计量。中文、全角标点和表情按双宽估算。
function displayWidth(value) {
  let widest = 0;
  for (const line of String(value ?? "").split(/\r?\n/)) {
    let width = 0;
    for (const char of line) {
      if (/\p{Mark}/u.test(char)) continue;
      width += /[\u3000-\u303f\uff01-\uff60\uffe0-\uffe6\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Emoji_Presentation}]/u.test(char) ? 2 : 1;
    }
    widest = Math.max(widest, width);
  }
  return widest;
}

const rosterHeaders = [
  "学校", "年级", "班级", "姓名", "班主任", "作品名称", "总分", "班级排名", "个人排名（全校）", "用户名"
];

function fitColumns(sheet, rows) {
  sheet["!cols"] = rows[0].map((_, i) => ({
    wch: Math.min(254, 2 + rows.reduce((max, row) => Math.max(max, displayWidth(row[i])), 0))
  }));
}

// SheetJS 社区版不写出自定义样式。只为本模块生成的纯文本、数值表添加
// 两个共享格式，避免为每个单元格重复写入整套样式。
function styleWorkbook(book) {
  const bytes = write(book, { type: "array", bookType: "xlsx" });
  const archive = CFB.read(new Uint8Array(bytes), { type: "array" });
  function editXml(path, edit) {
    const entry = CFB.find(archive, path);
    const xml = new TextDecoder().decode(entry.content);
    entry.content = new TextEncoder().encode(edit(xml));
    entry.size = entry.content.length;
  }

  const edges = ["left", "right", "top", "bottom"].map(edge =>
    `<${edge} style="thin"><color rgb="FF9FB6CC"/></${edge}>`).join("");
  const cellFormat = (font, fill) =>
    `<xf numFmtId="0" fontId="${font}" fillId="${fill}" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>`;

  editXml("/xl/styles.xml", xml => xml
    .replace(/<fonts .*?<\/fonts>/s, '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>')
    .replace(/<fills .*?<\/fills>/s, '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDDEEFF"/><bgColor indexed="64"/></patternFill></fill></fills>')
    .replace(/<borders .*?<\/borders>/s, `<borders count="2"><border/><border>${edges}</border></borders>`)
    .replace(/<cellXfs .*?<\/cellXfs>/s, `<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${cellFormat(0,0)}${cellFormat(1,2)}</cellXfs>`)
  );
  book.SheetNames.forEach((_, index) => {
    editXml(`/xl/worksheets/sheet${index+1}.xml`, xml =>
      xml.replace(/<c r="([A-Z]+)(\d+)"/g, (cell, col, row) => `${cell} s="${row === "1" ? 2 : 1}"`)
    );
  });
  const output = CFB.write(archive, { fileType: "zip", type: "buffer", compression: true });
  return new Blob([new Uint8Array(output)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  });
}

function addSheet(book, school, rows, suffix = "") {
  const base = school.replace(/[\\/:?*\[\]]/g, "-").trim().replace(/^'+|'+$/g, "") || "学校";
  const existing = new Set(book.SheetNames.map(name => name.toLowerCase()));
  let name;
  for (let i = 1; ; i++) {
    const tail = suffix + (i === 1 ? "" : ` (${i})`);
    name = base.slice(0, 31 - tail.length).replace(/['\uD800-\uDBFF]+$/, "") + tail;
    if (!existing.has(name.toLowerCase())) break;
  }
  const sheet = utils.aoa_to_sheet(rows);
  fitColumns(sheet, rows);
  utils.book_append_sheet(book, sheet, name);
}

async function fetchRows(client, params) {
  const { data } = await client.get("/admin/scores/export", { params, responseType: "arraybuffer" });
  const source = read(data, { type: "array" });
  const rows = utils.sheet_to_json(source.Sheets[source.SheetNames[0]], { header: 1, defval: "" });
  if (!rows.length) throw new Error("成绩表缺少表头");
  return rows;
}

export async function exportFiltered(client, params) {
  const book = utils.book_new();
  addSheet(book, "故事评分成绩", await fetchRows(client, params));
  return styleWorkbook(book);
}

export async function exportAllSchools(client) {
  // 重新读取完整班级列表，不使用当前表格筛选条件或分页结果。
  const { data } = await client.get("/admin/classes");
  const schools = new Map(data.classes.map(c => [Number(c.school_id), c.school_name]));
  if (!schools.size) throw new Error("暂无可导出的学校");
  const book = utils.book_new();
  // 顺序获取各校原始成绩，全部成功后才下载，避免漏校或并发请求过多。
  for (const [schoolId, schoolName] of schools) {
    if (!Number.isSafeInteger(schoolId) || schoolId < 1) throw new Error("学校编号无效");
    const rows = await fetchRows(client, { scope: "school", schoolId });
    const headers = rows[0];
    const columns = rosterHeaders.map(name => headers.indexOf(name));
    if (columns.includes(-1)) throw new Error("成绩表缺少选拔所需的列，请检查导出模板");
    const rankIndex = headers.indexOf("班级排名");
    const roster = [rosterHeaders];
    for (const row of rows.slice(1)) {
      const rank = Number(row[rankIndex]);
      if (Number.isInteger(rank) && rank >= 1 && rank <= 5) {
        roster.push(columns.map(i => row[i]));
      }
    }
    const name = schoolName || `学校${schoolId}`;
    addSheet(book, name, rows);
    addSheet(book, name, roster, "-选手名单");
  }
  return styleWorkbook(book);
}
