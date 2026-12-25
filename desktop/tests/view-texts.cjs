// Finds the texts a view or a module can show, by reading its syntax tree. Used by the text tests in desktop/tests
// and by the browser tests in web/tests, which check that none of these texts is left in English.
const fs=require('node:fs'),path=require('node:path');
const {parse}=require('@babel/parser');
const read=(folder,file)=>fs.readFileSync(path.join(__dirname,'..',folder,file),'utf8');
// Visits every node of a syntax tree with the nodes around it, nearest first.
function walk(node,visit,parents=[]){
 visit(node,parents);
 for(const [key,value] of Object.entries(node)){
  if(key==='loc'||key.endsWith('Comments'))continue;
  for(const child of Array.isArray(value)?value:[value])if(child&&typeof child.type==='string')walk(child,visit,[node,...parents]);
 }
}
// Reads a file and gives the texts an expression in it can be: a string, a branch of ?:, either side of || and ??,
// an item of a list the expression is mapped from, a constant, or a value of a constant object. Any other expression
// is listed in values, so a test can check where its texts come from.
function scanner(folder,file){
 const code=read(folder,file),ast=parse(code,{sourceType:folder==='src'?'module':'script',plugins:folder==='src'?['jsx']:[]});
 const constants=new Map(),values=new Set(),source=node=>code.slice(node.start,node.end);
 walk(ast.program,node=>{if(node.type==='VariableDeclarator'&&node.id.type==='Identifier'&&node.init)constants.set(node.id.name,node.init);});
 // A name a .map() callback takes from each item of a list written in the code, such as ([value,label])=>.
 function mapped(name,parents){
  for(const call of parents){
   if(call.type!=='CallExpression'||call.callee.type!=='MemberExpression'||call.callee.property.name!=='map')continue;
   const parameter=call.arguments[0]?.params?.[0];
   let items=call.callee.object;
   if(items.type==='CallExpression'&&source(items.callee)==='Object.entries'&&items.arguments[0]?.type==='Identifier'){
    const object=constants.get(items.arguments[0].name);
    if(object?.type==='ObjectExpression')items={type:'ArrayExpression',elements:object.properties.map(p=>({type:'ArrayExpression',elements:[{type:'StringLiteral',value:p.key.name??p.key.value},p.value]}))};
   }
   // A list copied from a variable, as in [...reasons], holds nothing written here.
   if(items.type!=='ArrayExpression'||items.elements.every(item=>item?.type==='SpreadElement'))continue;
   if(parameter?.type==='Identifier'&&parameter.name===name)return items.elements;
   const index=parameter?.type==='ArrayPattern'?parameter.elements.findIndex(e=>e?.type==='Identifier'&&e.name===name):-1;
   if(index>=0)return items.elements.map(item=>{if(item.type!=='ArrayExpression')throw Error('A '+file+' list item this scan cannot read: '+source(item));return item.elements[index];});
  }
  return null;
 }
 const options=(node,parents)=>{
  if(node.type==='StringLiteral')return[node.value];
  if(node.type==='TemplateLiteral'&&!node.expressions.length)return[node.quasis[0].value.cooked];
  if(node.type==='ConditionalExpression')return[...options(node.consequent,parents),...options(node.alternate,parents)];
  if(node.type==='LogicalExpression'&&node.operator!=='&&')return[...options(node.left,parents),...options(node.right,parents)];
  if(node.type==='Identifier'){
   const items=mapped(node.name,parents);if(items)return items.flatMap(item=>options(item,parents));
   const constant=constants.get(node.name);if(constant?.type==='StringLiteral')return[constant.value];
  }
  if(node.type==='MemberExpression'&&node.computed&&node.object.type==='Identifier'&&constants.get(node.object.name)?.type==='ObjectExpression')
   return constants.get(node.object.name).properties.flatMap(p=>options(p.value,parents));
  values.add(source(node));return[];
 };
 return{ast,values,source,options};
}
// A call to the function with this name, such as tr(...), or Error(...) with or without new.
const calls=(node,name)=>(node.type==='CallExpression'||node.type==='NewExpression')&&node.callee.type==='Identifier'&&node.callee.name===name;
// An error thrown in a try block whose catch ignores it never reaches a view: the catch sets its own text.
const replaced=parents=>parents.some((node,i)=>node.type==='TryStatement'&&parents[i-1]===node.block&&node.handler&&!node.handler.param);

// Text a view in desktop/src passes to tr() or label(), and the errors it sets or throws itself, which it shows through tr(error).
function viewTexts(file){
 const {ast,values,options}=scanner('src',file),texts=new Set();
 walk(ast.program,(node,parents)=>{
  if(['tr','label','setError','Error'].some(name=>calls(node,name))&&node.arguments[0])for(const text of options(node.arguments[0],[node,...parents]))if(text)texts.add(text);
 });
 return{texts,values:[...values].sort()};
}
// Text the performance and investment modules in desktop/electron hand to the Performance tab and the Stocks & funds
// workspace: errors they throw or keep, notes on a day's asset, fee types and the income policies of issuer facts.
// Values lists any other expression, by file.
function moduleTexts(){
 const texts=new Set(),values=new Set();
 for(const file of ['performance.cjs','performance-period.cjs','securities.cjs','securities-domain.cjs']){
  const scan=scanner('electron',file);
  walk(scan.ast.program,(node,parents)=>{
   const take=expression=>{for(const text of scan.options(expression,[node,...parents]))texts.add(text);};
   if(calls(node,'Error')&&node.arguments[0]&&!replaced(parents))take(node.arguments[0]);
   if(node.type==='AssignmentExpression'&&node.left.type==='Identifier'&&node.left.name==='error')take(node.right);
   // A note list spread into another (push(...r.issues)) holds notes this scan finds where they are added.
   if(node.type==='CallExpression'&&node.callee.type==='MemberExpression'&&['push','add'].includes(node.callee.property.name)&&scan.source(node.callee.object).endsWith('issues')&&node.arguments[0].type!=='SpreadElement')take(node.arguments[0]);
   if(node.type==='ObjectProperty'&&!node.computed&&node.key.name==='kind'&&parents.some(p=>p.type==='FunctionDeclaration'&&p.id.name==='feeLedger'))take(node.value);
   if(node.type==='CallExpression'&&node.callee.type==='MemberExpression'&&node.callee.property.name==='includes'&&node.callee.object.type==='ArrayExpression'&&node.arguments[0]&&scan.source(node.arguments[0])==='v.distribution')node.callee.object.elements.forEach(take);
  });
  for(const value of scan.values)values.add(file+': '+value);
 }
 return{texts,values:[...values].sort()};
}
module.exports={viewTexts,moduleTexts};
