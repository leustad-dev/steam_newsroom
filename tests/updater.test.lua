package.path = 'backend/?.lua;' .. package.path
local directory, checksum = assert(arg[1]), assert(arg[2])
local function read(path) local f=assert(io.open(path,'rb'));local s=f:read('*a');f:close();return s end
local function write(path,data) local f=assert(io.open(path,'wb'));assert(f:write(data));f:close() end
local data = read(directory .. '/asset.bin')
local sha = require('sha256')
assert(sha('')=='e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
assert(sha('abc')=='ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
assert(sha(data)==checksum)
assert(sha(string.rep('a',1000000))=='cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0')
local path=directory..'/steam-newsroom.star'
local calls, mode, renames = 0, '', 0
local original_open=io.open
io.open=function(file,access)
    if access=='wb' and (mode=='write-failure' and file==path..'.update' or mode=='backup-write-failure' and file==path..'.bak.tmp') then return nil,'denied' end
    local handle,err=original_open(file,access)
    if handle and access=='wb' and mode=='write-corrupt' and file==path..'.update' then
        return {write=function(_,value)return handle:write(value:sub(1,-2))end,flush=function()return handle:flush()end,close=function()return handle:close()end}
    end
    return handle,err
end
local fs={join=function(...)return table.concat({...},'/')end,
    is_symlink=function()return mode=='symlink'end,
    remove=os.remove,
    rename=function(from,to)
        renames=renames+1
        if mode=='backup-failure' and to==path..'.bak' or mode=='replacement-failure' and to==path then return nil,'denied' end
        return os.rename(from,to)
    end}
package.preload.fs=function()return fs end
local function request(url,options)
    calls=calls+1
    assert(options.verify_ssl and options.follow_redirects==false and options.timeout==20)
    if url:match('^https://api%.github%.com/') then return {status=200,body='[]'} end
    assert(url:match('^https://github%.com/leustad%-dev/steam_newsroom/releases/download/v0%.9%.3/') or url:match('^https://release%-assets%.githubusercontent%.com/'))
    if mode=='reentrant' then assert(package.loaded.updater.install('v0.9.3'):find('already in progress',1,true)) end
    if mode=='network' then return nil end
    if mode=='oversized' then return{status=200,body=string.rep('x',16777217)}end
    if url:find('SHA256SUMS',1,true) then
        local digest=mode=='checksum' and string.rep('0',64) or checksum
        if mode=='missing' then return{status=200,body=digest..'  unrelated.star\n'}end
        if mode=='duplicate' then return{status=200,body=(digest..'  steam-newsroom.star\n'):rep(2)}end
        return{status=200,body=digest..'  steam-newsroom.star\n'}
    end
    assert(options.method=='HEAD','Never fetch a binary bundle through the text response path')
    if mode=='evil-redirect' then return{status=302,headers={location='https://evil.example/asset'}}end
    if mode=='redirect' and url:match('^https://github%.com/') then return{status=302,headers={Location='https://release-assets.githubusercontent.com/test/asset?token=signed'}}end
    if mode=='head-oversized' then return{status=200,headers={['content-length']='16777217'}}end
    if mode=='head-missing-length' then return{status=200,headers={}}end
    return{status=200,headers={['content-length']=tostring(#data)}}
end
package.preload.http=function()return{get=request,request=request,download=function(url,file,options)
    calls=calls+1
    assert(options.verify_ssl and options.follow_redirects==false and options.timeout==30)
    assert(file==path..'.update')
    assert(url:match('^https://github%.com/leustad%-dev/steam_newsroom/releases/download/v0%.9%.3/steam%-newsroom%.star$') or url:match('^https://release%-assets%.githubusercontent%.com/'))
    if mode=='concurrent-change' then write(path,'externally replaced')end
    if mode=='partial-download' then write(file,data:sub(1,20));return{success=false,status=200,bytes_written=20}end
    write(file,data)
    return{success=true,status=200,bytes_written=#data}
end}end
local getenv=os.getenv
os.getenv=function(name)if name=='MILLENNIUM__PLUGINS_PATH'then return directory end;return getenv(name)end
local function fresh()
    package.loaded.updater=nil
    write(path,'original installed bundle')
    return require('updater')
end
local updater=fresh()
assert(updater.releases()=='[]')
local before=calls
for _,tag in ipairs({'../evil','v1.2.3/evil','https://evil','v1.2.3?x=1','v1.2.3;bad'})do assert(updater.install(tag):find('Invalid',1,true))end
assert(calls==before)
for _,failure in ipairs({'symlink','network','oversized','checksum','missing','duplicate','evil-redirect','backup-failure','replacement-failure','write-failure','backup-write-failure','write-corrupt','head-oversized','head-missing-length','partial-download'})do
    mode=failure;updater=fresh();renames=0
    assert(updater.install('v0.9.3'):find('could not be installed',1,true),failure)
    assert(read(path)=='original installed bundle',failure)
    local f=io.open(path..'.update','rb');assert(not f,'temporary remains');if f then f:close()end
    mode='';assert(updater.install('v0.9.3')=='{"ok":true}','retry '..failure)
    assert(read(path)==data and read(path..'.bak')=='original installed bundle')
end
mode='concurrent-change';updater=fresh()
assert(updater.install('v0.9.3'):find('could not be installed',1,true))
assert(read(path)=='externally replaced')
mode='reentrant';updater=fresh()
assert(updater.install('v0.9.3')=='{"ok":true}')
mode='redirect';updater=fresh()
assert(updater.install('v0.9.3')=='{"ok":true}')
assert(read(path)==data and read(path..'.bak')=='original installed bundle')
local previous_calls=calls
assert(updater.install('v0.9.3')=='{"ok":true}')
assert(calls==previous_calls)
assert(updater.install('v0.9.4'):find('Restart Steam',1,true))
print('Updater contracts passed')
