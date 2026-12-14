const fs = require('fs');
const path = require('path');
const translations = require('../translations.json');
const template = fs.readFileSync(path.join(process.cwd(),'index.html'),'utf8');
const escape = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
module.exports = (req,res) => {
 const lang = Object.hasOwn(translations,req.query.lang) ? req.query.lang : 'fr';
 const d = translations[lang];
 const url = 'https://unware.studio/' + (lang==='fr'?'':lang+'/');
 const html = template.replace(/@@(\w+)@@/g,(_,k)=>k==='LANG'?(lang==='zh'?'zh-Hans':lang):k==='URL'?url:k==='SCHEMA'?String(d.schema).replace(/</g,'\\u003c'):escape(d[k]??''));
 res.setHeader('Content-Type','text/html; charset=utf-8');
 res.setHeader('Cache-Control','public, s-maxage=300');
 res.send(html);
};
