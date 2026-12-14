const {spawn}=require('child_process'),fs=require('fs'),path=require('path');const {once}=require('events');
const root=path.resolve(__dirname,'../..');const children=[];
const run=(args,cwd,env)=>{const p=spawn(process.execPath,args,{cwd,env,stdio:['ignore','pipe','pipe']});children.push(p);p.stderr.on('data',d=>process.stderr.write(d));return p;};
(async()=>{try {
const env={PATH:process.env.PATH,TMPDIR:process.env.TMPDIR,PLAYWRIGHT_MODULE:process.env.PLAYWRIGHT_MODULE};
const backend=run(['scripts/run-safe-environment.cjs','--development'],root+'/server',env);
await new Promise((resolve,reject)=>{backend.stdout.on('data',d=>{process.stdout.write(d);if(d.toString().includes('API ready.'))resolve();});backend.on('exit',code=>reject(Error('Backend stopped '+code)));});
const runtime=JSON.parse(fs.readFileSync(root+'/server/tmp/dev-runtime.json','utf8'));
const migrate=run(['scripts/migrate-hanukkah-finance.cjs'],root+'/server',{...env,NODE_ENV:'development',SAFE_MONGO_MANIFEST:runtime.manifest});migrate.stdout.pipe(process.stdout);if((await once(migrate,'exit'))[0])throw Error('Migration failed');
const vite=run(['node_modules/vite/bin/vite.js'],root+'/client',env);
await new Promise((resolve,reject)=>{vite.stdout.on('data',d=>{process.stdout.write(d);if(d.toString().includes('Local:'))resolve();});vite.on('exit',c=>reject(Error('Vite stopped '+c)));});
for(const file of [path.join(root,'client/scripts/test-hanukkah-finance-ui.cjs'),path.join(root,'client/scripts/test-campaign-content-regression.cjs')]){const check=run([file],root,env);check.stdout.pipe(process.stdout);if((await once(check,'exit'))[0])throw Error('UI checks failed');}
}finally{for(const p of children.reverse())if(p.exitCode===null){p.kill('SIGTERM');await once(p,'exit');}}})().catch(e=>{console.error(e);process.exitCode=1;});
