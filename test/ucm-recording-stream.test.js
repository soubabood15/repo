import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {gzipSync} from 'node:zlib';
import {recordingStream} from '../connector/ucm-recording-stream.mjs';
import {recordingFiles} from '../connector/ucm-audio-bridge.mjs';
const wav=Buffer.from('RIFF1234WAVEtest-audio');
function tarEntry(name,body,type='0'){
 const h=Buffer.alloc(512);h.write(name,0);h.write('0000644\0',100);h.write('0000000\0',108);h.write('0000000\0',116);h.write(body.length.toString(8).padStart(11,'0')+'\0',124);h.fill(32,148,156);h.write(type,156);h.write('ustar\0',257);const sum=h.reduce((a,b)=>a+b,0);h.write(sum.toString(8).padStart(6,'0')+'\0 ',148);return Buffer.concat([h,body,Buffer.alloc((512-body.length%512)%512)]);
}
async function read(stream){const parts=[];for await(const part of stream)parts.push(part);return Buffer.concat(parts)}
function chunks(bytes){return Readable.from((function*(){for(let i=0;i<bytes.length;i+=7)yield bytes.subarray(i,i+7)})())}
test('TAR and gzip TAR stream only the named recording across arbitrary network chunks',async()=>{
 const archive=Buffer.concat([tarEntry('other.wav',Buffer.from('not-the-call')),tarEntry('2026-10/auto.wav',wav),Buffer.alloc(1024)]);
 for(const input of [archive,gzipSync(archive)])assert.deepEqual(await read(await recordingStream(chunks(input),{filename:'2026-10/auto.wav'})),wav);
});
test('a missing requested recording never plays another archive member',async()=>{
 const archive=Buffer.concat([tarEntry('other.wav',wav),Buffer.alloc(1024)]);
 await assert.rejects(recordingStream(chunks(archive),{filename:'auto.wav'}),/RECORDING_NOT_FOUND/);
});
test('JSON API errors preserve only a numeric status, while HTML login pages get their own code',async()=>{
 await assert.rejects(recordingStream(chunks(Buffer.from('{"status":-6,"response":{"private":"do not expose"}}'))),error=>error.code==='RECORDING_API_ERROR'&&error.apiStatus===-6&&!error.message.includes('private'));
 await assert.rejects(recordingStream(chunks(Buffer.from('<!doctype html><html>Login</html>'))),/RECORDING_API_RESPONSE/);
});
test('archives cannot use path traversal or corrupted gzip data',async()=>{
 await assert.rejects(recordingStream(chunks(Buffer.concat([tarEntry('../auto.wav',wav),Buffer.alloc(1024)])),{filename:'auto.wav'}),/RECORDING_ARCHIVE_INVALID/);
 await assert.rejects(recordingStream(chunks(Buffer.from([0x1f,0x8b,0,0,0,0,0,0,0,0,0,0,0]))),/RECORDING_ARCHIVE_INVALID/);
});
test('legacy @ file lists become separate requests and encrypted names have a distinct error',()=>{
 assert.equal(recordingFiles('2026-10/one.wav@2026-10/two.wav').length,2);
 assert.throws(()=>recordingFiles('2026-10/one.venc'),/RECORDING_ENCRYPTED/);
});

test('queue recording names use the queue directory without changing the filename',()=>{
 const filename='q6500-0790000000-20261023-200126-1792774866.4373-116.wav';
 assert.deepEqual(recordingFiles('2026-10/'+filename),[{filedir:'queue',filename:'2026-10/'+filename}]);
 assert.deepEqual(recordingFiles(filename),[{filedir:'queue',filename}]);
 assert.deepEqual(recordingFiles('2026-10/auto-123-116-456.wav'),[{filedir:'monitor',filename:'2026-10/auto-123-116-456.wav'}]);
 assert.deepEqual(recordingFiles('monitor/'+filename),[{filedir:'monitor',filename}]);
});
