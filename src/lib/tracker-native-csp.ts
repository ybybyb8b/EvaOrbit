/** Keep the bundle network-closed; original images use one exact owned R2 origin. */
export function trackerNativeCsp(endpoint?:string) {
  const value=endpoint?.trim()??"";
  const r2=/^https:\/\/[a-f0-9]{32}\.r2\.cloudflarestorage\.com\/?$/.test(value)?` ${value.replace(/\/$/,"")}`:"";
  return `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://i0.hdslb.com/bfs/archive/ https://i1.hdslb.com/bfs/archive/ https://i2.hdslb.com/bfs/archive/${r2}; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`;
}
