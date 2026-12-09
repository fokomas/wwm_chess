param(
    [int]$Port = 8080
)

$ErrorActionPreference = "Stop"
$repoRoot = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
$root = [System.IO.Path]::GetFullPath((Join-Path $repoRoot "public"))
if (-not (Test-Path -LiteralPath $root -PathType Container)) {
    throw "找不到網站公開目錄: $root"
}
$prefix = "http://localhost:$Port/"

$mimeTypes = @{
    ".html"  = "text/html; charset=utf-8"
    ".htm"   = "text/html; charset=utf-8"
    ".js"    = "application/javascript; charset=utf-8"
    ".mjs"   = "application/javascript; charset=utf-8"
    ".css"   = "text/css; charset=utf-8"
    ".json"  = "application/json; charset=utf-8"
    ".svg"   = "image/svg+xml"
    ".webp"  = "image/webp"
    ".png"   = "image/png"
    ".jpg"   = "image/jpeg"
    ".jpeg"  = "image/jpeg"
    ".gif"   = "image/gif"
    ".ico"   = "image/x-icon"
    ".woff"  = "font/woff"
    ".woff2" = "font/woff2"
    ".txt"   = "text/plain; charset=utf-8"
    ".md"    = "text/markdown; charset=utf-8"
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($prefix)
$listener.Start()

Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "  江湖弈本機預覽伺服器已啟動 (PowerShell)" -ForegroundColor Green
Write-Host "  網址: $prefix" -ForegroundColor Yellow
Write-Host "  根目錄: $root" -ForegroundColor Gray
Write-Host "  按 Ctrl+C 停止伺服器" -ForegroundColor Gray
Write-Host "==========================================" -ForegroundColor Cyan

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $request = $context.Request
        $response = $context.Response

        try {
            $rawPath = [System.Uri]::UnescapeDataString($request.Url.AbsolutePath)
            if ($rawPath -eq "/" -or [string]::IsNullOrWhiteSpace($rawPath)) {
                $relPath = "index.html"
            } else {
                $relPath = $rawPath.TrimStart("/") -replace "/", "\"
            }

            $fullPath = [System.IO.Path]::GetFullPath((Join-Path $root $relPath))
            if (-not $fullPath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {
                $response.StatusCode = 403
                $buf = [System.Text.Encoding]::UTF8.GetBytes("403 Forbidden")
                $response.OutputStream.Write($buf, 0, $buf.Length)
                continue
            }

            if (Test-Path -LiteralPath $fullPath -PathType Container) {
                $fullPath = Join-Path $fullPath "index.html"
            }

            if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
                $response.StatusCode = 404
                $response.ContentType = "text/plain; charset=utf-8"
                $buf = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found: $rawPath")
                $response.OutputStream.Write($buf, 0, $buf.Length)
                Write-Host ("404 {0}" -f $rawPath) -ForegroundColor Red
                continue
            }

            $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
            $contentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { "application/octet-stream" }

            $bytes = [System.IO.File]::ReadAllBytes($fullPath)
            $response.StatusCode = 200
            $response.ContentType = $contentType
            $response.Headers["Cache-Control"] = "no-cache"
            $response.ContentLength64 = $bytes.Length
            $response.OutputStream.Write($bytes, 0, $bytes.Length)
            Write-Host ("200 {0} ({1})" -f $rawPath, $contentType) -ForegroundColor DarkGray
        } catch {
            $response.StatusCode = 500
            Write-Host ("500 {0}: {1}" -f $request.Url.AbsolutePath, $_) -ForegroundColor Red
        } finally {
            $response.OutputStream.Close()
        }
    }
} finally {
    $listener.Stop()
    $listener.Close()
    Write-Host "伺服器已關閉。" -ForegroundColor Yellow
}
