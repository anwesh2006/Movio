process.env.MOVIO_PUBLIC='dist';
const {createServer}=await import('../server.mjs');
const port=Number(process.env.PORT||4173),host=process.env.HOST||'127.0.0.1';
createServer().listen(port,host,()=>console.log('Movio preview: http://'+host+':'+port));
