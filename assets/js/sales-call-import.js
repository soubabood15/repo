const MAX_FILE = 2 * 1024 * 1024;
const MAX_XML = 4 * 1024 * 1024;
const headers = [
  ['phone','phone number','رقم الهاتف','الرقم'],
  ['business name','name','اسم النشاط','الاسم'],
  ['location','الموقع'],
  ['category','business category','الفئة','فئة النشاط']
];
const namespace='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relationshipNamespace='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const nodes=(node,tag)=>Array.from(node.getElementsByTagNameNS(namespace,tag));
const text=(node,tag)=>nodes(node,tag).map(child=>child.textContent).join('');

function parseXml(bytes,parse){
  if(!bytes)throw new Error('Missing worksheet data.');
  const xml=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw new Error('Workbook contains unsupported XML.');
  const doc=parse(xml);
  if(doc.getElementsByTagName('parsererror').length)throw new Error('Workbook XML is invalid.');
  return doc;
}

function unzipSelected(source, match, unzip){
  let uncompressed=0;
  return unzip(source,{filter:file=>{
    if(!match(file.name))return false;
    uncompressed+=file.originalSize;
    if(!Number.isSafeInteger(uncompressed)||uncompressed>MAX_XML)throw new Error('The worksheet is too large.');
    return true;
  }});
}

export function readCallWorkbook(bytes,unzip,parse=xml=>new DOMParser().parseFromString(xml,'application/xml')){
  if(bytes.length>MAX_FILE||bytes[0]!==0x50||bytes[1]!==0x4b)throw new Error('Select an XLSX file of 2 MB or less.');
  const paths=new Set(['xl/workbook.xml','xl/_rels/workbook.xml.rels','xl/sharedStrings.xml']);
  const core=unzipSelected(bytes,name=>paths.has(name),unzip);
  const book=parseXml(core['xl/workbook.xml'],parse);
  const sheet=nodes(book,'sheet').find(item=>item.getAttribute('name')?.toLowerCase()==='contacts');
  const relations=parseXml(core['xl/_rels/workbook.xml.rels'],parse);
  const relationId=sheet?.getAttributeNS(relationshipNamespace,'id');
  const relation=Array.from(relations.getElementsByTagNameNS('*','Relationship')).find(item=>item.getAttribute('Id')===relationId);
  const target=relation?.getAttribute('Target');
  const sheetPath=target?.startsWith('/')?target.slice(1):'xl/'+target;
  if(!/^xl\/worksheets\/[A-Za-z0-9_.-]+\.xml$/.test(sheetPath)||relation?.getAttribute('TargetMode')==='External'){
    throw new Error('The workbook must contain the Contacts sheet from the template.');
  }
  const rawSheet=unzipSelected(bytes,name=>name===sheetPath,unzip);
  const worksheet=parseXml(rawSheet[sheetPath],parse);
  const shared=core['xl/sharedStrings.xml']?nodes(parseXml(core['xl/sharedStrings.xml'],parse),'si').map(item=>text(item,'t')):[];
  const rows=nodes(worksheet,'row').map((row,index)=>{
    const values=new Map();
    for(const cell of nodes(row,'c')){
      const column=cell.getAttribute('r')?.match(/^([A-Z]+)[1-9]\d*$/)?.[1];
      if(!column)continue;
      const type=cell.getAttribute('t'), value=text(cell,'v');
      values.set(column,{
        value:(type==='s'?shared[Number(value)]||'':type==='inlineStr'?text(cell,'t'):value).trim(),
        formula:nodes(cell,'f').length>0
      });
    }
    return {number:Number(row.getAttribute('r'))||index+1,values};
  });
  const first=rows.find(row=>row.number===1);
  const columns=headers.map(aliases=>[...(first?.values||[])].find(([,cell])=>aliases.includes(cell.value.toLowerCase()))?.[0]);
  if(columns.some(column=>!column))throw new Error('Keep the Phone, Business name, Location and Category column headings.');
  const items=[];
  for(const row of rows){
    if(row.number===1)continue;
    const cells=columns.map(column=>row.values.get(column));
    if(cells.some(cell=>cell?.formula))throw new Error('Row '+row.number+': replace formulas with their values.');
    const [phone,name,location,category]=cells.map(cell=>cell?.value||'');
    if(!phone&&!name&&!location&&!category)continue;
    if(!phone||!location||!category)throw new Error('Row '+row.number+': enter a phone number, location and category.');
    items.push({row:row.number,phone,name,location,category});
    if(items.length>500)throw new Error('Upload up to 500 contacts per file.');
  }
  if(!items.length)throw new Error('The Contacts sheet contains no numbers.');
  return items;
}

function importKey(value){
  return value.normalize('NFKD').toLowerCase()
    .replace(/\p{M}|[ـ\u200e\u200f\u061c]/gu,'')
    .replace(/[ىی]/g,'ي').replace(/ک/g,'ك')
    .replace(/[\s_-]+/g,' ').trim();
}

const categoryAliases={
  cafe:['coffee shop','coffeehouse','كافيه','كافي','قهوة','مقهئ'],
  restaurant:['restaurants','مطاعم'],
  retail:['store','shop','تجزئة','محل'],
  hotel:['hotels','فنادق'],
  clinic:['clinics','عيادات'],
  services:['service','خدمة'],
  other:['others','أخرى','اخر']
};

export function matchCallImportEntry(entry,locations,categories){
  const key=importKey(entry.location);
  const matches=locations.filter(value=>importKey(value)===key);
  const location=locations.find(value=>value===entry.location)||(matches.length===1?matches[0]:undefined);
  const category=Object.entries(categories).find(([code,labels])=>
    [code,...labels,...(categoryAliases[code]||[])].some(label=>importKey(label)===importKey(entry.category))
  )?.[0];
  return {location,category,ambiguousLocation:matches.length>1&&!location};
}
