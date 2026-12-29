'use strict'
// Describe only what the pixels show. A uniform rectangle alone cannot
// distinguish a deleted placeholder from an icon or a change in visibility.
function solid(image,{x,y,w,h}){
  const {data,width}=image, first=data.readUInt32BE((y*width+x)*4)
  if((first&255)!==255)return null
  for(let j=y;j<y+h;j++){
    const end=(j*width+x+w)*4
    for(let i=(j*width+x)*4;i<end;i+=4)if(data.readUInt32BE(i)!==first)return ''
  }
  return first===0xffffffff?'纯白':'纯色 #'+(first>>>8).toString(16).padStart(6,'0').toUpperCase()
}
function appearance(before,after,box){
  const a=solid(before,box), b=solid(after,box)
  if(a===null || b===null || a===b)return null
  const describe=color=>color?'该区域为'+color:'该区域有可见内容'
  return {before:describe(a),after:describe(b)}
}
module.exports={appearance}
