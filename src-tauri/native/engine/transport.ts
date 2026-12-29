declare function nativeCall(input:string):string
export async function invoke(command:string, request:unknown) {
  if(command !== "sidecar_http") throw Error("command")
  const reply = JSON.parse(nativeCall(JSON.stringify(request)))
  if(reply.error) throw reply.error
  return reply
}
