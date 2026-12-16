const utf8=new TextEncoder();
const xml=value=>String(value??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
const headings=rows=>[...new Set(rows.flatMap(Object.keys))];
const csv=value=>'"'+String(typeof value==='string'&&/^[\s\uFEFF]*[=+\-@\t\r\n]/.test(value)?"'"+value:value??'').replaceAll('"','""')+'"';
const types={
  csv:'text/csv; charset=utf-8',
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf:'application/pdf'
};
function concat(chunks){
  const output=new Uint8Array(chunks.reduce((total,chunk)=>total+chunk.length,0));
  let offset=0;
  for(const chunk of chunks){output.set(chunk,offset);offset+=chunk.length;}
  return output;
}
function header(size,entries){
  const bytes=new Uint8Array(size), view=new DataView(bytes.buffer);
  for(const [offset,value,width] of entries){
    if(width===2)view.setUint16(offset,value,true);
    else view.setUint32(offset,value,true);
  }
  return bytes;
}
function zip(files){
  const local=[],central=[];
  let offset=0;
  for(const [name,content] of Object.entries(files)){
    const bytes=utf8.encode(content), path=utf8.encode(name);
    let crc=0xffffffff;
    for(const byte of bytes){
      crc^=byte;
      for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    const common=[[0,0x04034b50],[4,20,2],[12,33,2],[14,crc^0xffffffff],[18,bytes.length],[22,bytes.length],[26,path.length,2]];
    local.push(header(30,common),path,bytes);
    central.push(header(46,[[0,0x02014b50],[4,20,2],...common.slice(1).map(([position,value,width])=>[position+2,value,width]),[42,offset]]),path);
    offset+=30+path.length+bytes.length;
  }
  const directory=concat(central), count=central.length/2;
  return concat([...local,directory,header(22,[[0,0x06054b50],[8,count,2],[10,count,2],[12,directory.length],[16,offset]])]);
}
function xlsx(groups){
  const ns='http://schemas.openxmlformats.org', main=ns+'/spreadsheetml/2006/main', rel=ns+'/officeDocument/2006/relationships', pkg=ns+'/package/2006/relationships';
  const ct='application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const files={}, sheets=[], definitions=[], links=[];
  function cell(value,head=false){
    if(typeof value==='number')return '<c><v>'+value+'</v></c>';
    if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value)))return '<c s="2"><v>'+(Date.parse(value)/86400000+25569)+'</v></c>';
    return '<c t="inlineStr"'+(head?' s="1"':'')+'><is><t xml:space="preserve">'+xml(value)+'</t></is></c>';
  }
  for(const [index,[name,rows]] of Object.entries(groups).entries()){
    const number=index+1, path='worksheets/sheet'+number+'.xml', keys=headings(rows);
    sheets.push('<sheet name="'+xml(name)+'" sheetId="'+number+'" r:id="rId'+number+'"/>');
    definitions.push('<Override PartName="/xl/'+path+'" ContentType="'+ct+'worksheet+xml"/>');
    links.push('<Relationship Id="rId'+number+'" Type="'+rel+'/worksheet" Target="'+path+'"/>');
    files['xl/'+path]='<worksheet xmlns="'+main+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData><row>'+keys.map(key=>cell(key,true)).join('')+'</row>'+rows.map(row=>'<row>'+keys.map(key=>cell(row[key])).join('')+'</row>').join('')+'</sheetData></worksheet>';
  }
  files['[Content_Types].xml']='<Types xmlns="'+ns+'/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="'+ct+'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="'+ct+'styles+xml"/>'+definitions.join('')+'</Types>';
  files['_rels/.rels']='<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  files['xl/_rels/workbook.xml.rels']='<Relationships xmlns="'+pkg+'">'+links.join('')+'<Relationship Id="rIdStyles" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>';
  files['xl/workbook.xml']='<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><sheets>'+sheets.join('')+'</sheets></workbook>';
  files['xl/styles.xml']='<styleSheet xmlns="'+main+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF104C79"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  return zip(files);
}
function pdf(groups,meta){
  const ascii=value=>String(value??'').replace(/[^\x20-\x7e]/g,'?').replace(/[\\()]/g,'\\$&');
  const text=(value,x,y,size=10)=>'BT /F1 '+size+' Tf '+x+' '+y+' Td ('+ascii(value)+') Tj ET\n';
  const pages=[];
  const chart=groups.KPIs?.filter(row=>typeof row.actual==='number'&&typeof row.target==='number').slice(0,18);
  if(chart?.length)pages.push({name:'Actual vs. target',lines:[],chart});
  for(const [name,rows] of Object.entries(groups)){
    const lines=[];
    for(const row of rows){
      for(const [key,value] of Object.entries(row)){
        if(value==null||value==='')continue;
        const plain=key+': '+String(value).replace(/[\r\n]+/g,' ');
        lines.push(...(plain.match(/.{1,100}/g)||[]));
      }
      lines.push('');
    }
    if(!lines.length)lines.push('No records');
    for(let i=0;i<lines.length;i+=47)pages.push({name,lines:lines.slice(i,i+47)});
  }
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const kids=[];
  for(const [index,page] of pages.entries()){
    const pageId=objects.length+1;
    kids.push(pageId+' 0 R');
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents '+(pageId+1)+' 0 R >>');
    let content='0.06 0.26 0.42 rg 0 697 612 95 re f\n1 1 1 rg\n';
    content+=text('NEWTEL eBook  |  Sales Hub',38,751,20)+text(meta.company+'  |  '+meta.from+' to '+meta.to,38,723,11)+'0.08 0.17 0.25 rg\n';
    content+=text(page.name,38,675,15)+page.lines.map((line,i)=>text(line,38,652-i*13)).join('');
    if(page.chart){
      for(const [i,row] of page.chart.entries()){
        const y=648-i*31, maximum=Math.max(row.actual,row.target,1);
        content+=text(row.metric,38,y,10)+'0.03 0.49 0.46 rg 190 '+(y-1)+' '+(row.actual/maximum*210)+' 5 re f\n';
        content+='0.19 0.4 0.63 rg 190 '+(y-8)+' '+(row.target/maximum*210)+' 5 re f\n';
        content+='0.08 0.17 0.25 rg\n'+text(row.actual+' / '+row.target,412,y,10);
      }
    }
    content+=text('Page '+(index+1)+' of '+pages.length,38,30,9);
    objects.push('<< /Length '+content.length+' >>\nstream\n'+content+'endstream');
  }
  objects[1]='<< /Type /Pages /Kids ['+kids.join(' ')+'] /Count '+kids.length+' >>';
  const offsets=[0];
  let output='%PDF-1.4\n';
  for(const [i,object] of objects.entries()){
    offsets.push(output.length);
    output+=(i+1)+' 0 obj\n'+object+'\nendobj\n';
  }
  const xref=output.length;
  return output+'xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Root 1 0 R /Size '+offsets.length+' >>\nstartxref\n'+xref+'\n%%EOF\n';
}
export function makeSalesExport(format,groups,meta){
  let data;
  if(format==='csv'){
    const keys=headings(Object.values(groups).flat());
    const rows=Object.entries(groups).flatMap(([name,items])=>items.map(row=>[name,...keys.map(key=>row[key])].map(csv).join(',')));
    data='\uFEFF'+[['Dataset',...keys].map(csv).join(','),...rows].join('\r\n');
  }else if(format==='xlsx')data=xlsx(groups);
  else data=pdf(groups,meta);
  return {data,type:types[format]};
}
