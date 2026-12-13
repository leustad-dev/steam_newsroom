local http = require("http")
local repository = "https://github.com/leustad-dev/steam_newsroom/releases/download/"
local bundle_limit = 16777216
local busy, installed = false, nil

local function get(url, limit, redirects, head)
    for attempt = 0, redirects do
        local send = head and http.request or http.get
        local response = send(url, {
            method = head and "HEAD" or "GET",
            timeout = 20, verify_ssl = true, follow_redirects = false,
            headers = { Accept = "application/vnd.github+json" }, user_agent = "Steam-Newsroom-Updater",
        })
        if not response then error("unreachable") end
        if response.status == 200 then
            if head then
                local length
                for key, value in pairs(response.headers or {}) do if key:lower() == "content-length" then length = tonumber(value) end end
                if not length or length ~= math.floor(length) or length < 32 or length > limit then error("download size") end
                return url, length
            end
            if type(response.body) ~= "string" or #response.body > limit then error("size") end
            return response.body
        end
        if attempt == redirects or not ({[301]=true,[302]=true,[303]=true,[307]=true,[308]=true})[response.status] then error("http") end
        local location
        for key, value in pairs(response.headers or {}) do if key:lower() == "location" then location = value end end
        -- GitHub release assets redirect to this fixed HTTPS CDN. Never follow arbitrary destinations.
        if type(location) ~= "string" or not location:match("^https://release%-assets%.githubusercontent%.com/[^%s%c]+$") then error("redirect") end
        url = location
    end
end

local function read(path, limit)
    local file = assert(io.open(path, "rb"))
    local data = file:read(limit + 1)
    local closed = file:close()
    if not closed or not data or #data > limit then error("read") end
    return data
end

local function write(path, data, created)
    local file = assert(io.open(path, "wb"))
    created[path] = true
    local written = file:write(data)
    local flushed = file:flush()
    local closed = file:close()
    if not written or not flushed or not closed then error("write") end
end

local function valid_tag(tag)
    return type(tag) == "string" and #tag <= 80 and tag:match("^v%d+%.%d+%.%d+[%w%.%-]*$")
end

local updater = {}
function updater.releases()
    local ok, body = pcall(get, "https://api.github.com/repos/leustad-dev/steam_newsroom/releases?per_page=100", 1048576, 0)
    return ok and body or '{"error":"Plugin updates could not be checked. Try again later."}'
end

function updater.install(tag)
    if not valid_tag(tag) then return '{"error":"Invalid plugin release."}' end
    if busy then return '{"error":"A plugin update is already in progress."}' end
    if installed then
        if installed == tag then return '{"ok":true}' end
        return '{"error":"Restart Steam to finish the installed update."}'
    end
    busy = true
    local fs, temporary, backup_temp
    local created = {}
    local ok = pcall(function()
        fs = require("fs")
        local sha256 = require("sha256")
        local root = os.getenv("MILLENNIUM__PLUGINS_PATH")
        if not root or root == "" then error("path") end
        local path = fs.join(root, "steam-newsroom.star")
        local backup = path .. ".bak"
        temporary, backup_temp = path .. ".update", backup .. ".tmp"
        for _, item in ipairs({path, backup, temporary, backup_temp}) do
            if fs.is_symlink(item) then error("symlink") end
        end
        local previous = read(path, bundle_limit)
        local sums = get(repository .. tag .. "/SHA256SUMS", 16384, 2)
        local expected
        for line in (sums .. "\n"):gmatch("([^\n]*)\n") do
            local digest, name = line:gsub("\r$", ""):match("^([%x]+)%s+%*?([^%s]+)$")
            if name == "steam-newsroom.star" and #digest == 64 then
                if expected then error("duplicate checksum") end
                expected = digest:lower()
            end
        end
        if not expected then error("checksum missing") end
        -- Normal HTTP response bodies pass through text-oriented RPC. Download binary assets directly to disk.
        if type(http.download) ~= "function" then error("binary downloads unavailable") end
        local url, length = get(repository .. tag .. "/steam-newsroom.star", bundle_limit, 2, true)
        if fs.is_symlink(temporary) then error("symlink") end
        created[temporary] = true
        local downloaded = http.download(url, temporary, {
            timeout = 30, verify_ssl = true, follow_redirects = false, user_agent = "Steam-Newsroom-Updater",
        })
        if not downloaded or not downloaded.success or downloaded.status ~= 200 or downloaded.bytes_written ~= length then error("download") end
        local data = read(temporary, bundle_limit)
        if #data ~= length or sha256(data) ~= expected then error("checksum mismatch") end
        write(backup_temp, previous, created)
        if read(backup_temp, bundle_limit) ~= previous then error("backup verification") end
        if not fs.rename(backup_temp, backup, false) then error("backup replacement") end
        -- Keep the original file in place until the fully verified replacement is ready.
        if read(path, bundle_limit) ~= previous then error("installed bundle changed") end
        if not fs.rename(temporary, path, false) then error("replacement") end
        installed = tag
    end)
    if fs then
        if temporary and created[temporary] then pcall(fs.remove, temporary) end
        if backup_temp and created[backup_temp] then pcall(fs.remove, backup_temp) end
    end
    busy = false
    return ok and '{"ok":true}' or '{"error":"The plugin update could not be installed. The current plugin is still available. Retry or use View release to install manually."}'
end
return updater
