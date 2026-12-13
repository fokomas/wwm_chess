$ErrorActionPreference = 'Stop'

$root          = if ($PSScriptRoot) { Split-Path -Parent $PSScriptRoot } else { (Resolve-Path ".").Path }
$publicDir     = Join-Path $root "public"
$varsJsonPath  = Join-Path $publicDir "data\variables.json"
$outVarsDir    = Join-Path $publicDir "assets\variables"
$rawDir        = Join-Path $root "raw_images"
$extractIcons  = Join-Path $root "scripts\extract_icons.ps1"

New-Item -ItemType Directory -Force -Path $outVarsDir | Out-Null

# Reuse WebpVplEncoder directly from scripts/extract_icons.ps1
$srcLines = Get-Content -Encoding UTF8 $extractIcons
$webpLines = $srcLines[14..413] -join "`r`n"

$extractorCode = $webpLines + "`r`n" + @'
public static class VarIconExtractor
{
    public struct RectBox { public int X, Y, W, H; }

    public static RectBox FindNonWhiteBounds(Bitmap bmp, int x0, int y0, int x1, int y1)
    {
        int w = bmp.Width, h = bmp.Height;
        x0 = Math.Max(0, x0); y0 = Math.Max(0, y0);
        x1 = Math.Min(w, x1); y1 = Math.Min(h, y1);
        int minX = x1, maxX = x0, minY = y1, maxY = y0;
        for (int y = y0 + 2; y < y1 - 2; y += 2)
        {
            for (int x = x0 + 2; x < x1 - 2; x += 2)
            {
                Color c = bmp.GetPixel(x, y);
                if (c.R < 240 || c.G < 240 || c.B < 240)
                {
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
        }
        if (maxX <= minX + 40 || maxY <= minY + 40) return new RectBox { X = x0, Y = y0, W = 0, H = 0 };
        return new RectBox { X = minX, Y = minY, W = maxX - minX + 1, H = maxY - minY + 1 };
    }

    private static double ColorDist(Color c, double br, double bg, double bb)
    {
        double dr = c.R - br, dg = c.G - bg, db = c.B - bb;
        return Math.Sqrt(dr * dr + dg * dg + db * db);
    }

    private static double Lum(Color c)
    {
        return 0.299 * c.R + 0.587 * c.G + 0.114 * c.B;
    }

    public static Bitmap ExtractRowIcon(Bitmap src, int px, int py, int pw, int ph, double totalRows, int rowIdx, int targetSize, int tintR, int tintG, int tintB)
    {
        double rowH = ph / totalRows;
        int ry0 = Math.Max(0, py + (int)Math.Round(rowIdx * rowH) + 3);
        int ry1 = Math.Min(src.Height - 1, py + (int)Math.Round((rowIdx + 1) * rowH) - 3);
        int effH = Math.Max(12, ry1 - ry0 + 1);

        // Estimate local row background color from upper/lower interior margins
        var rs = new List<int>();
        var gs = new List<int>();
        var bs = new List<int>();
        int bgSampleR = Math.Min(src.Width - 1, px + Math.Max(140, (int)(pw * 0.22)));
        int mOff = Math.Min(8, Math.Max(3, effH / 14));
        for (int x = px + 8; x <= bgSampleR; x += 3)
        {
            foreach (int sy in new int[] { ry0 + mOff, ry1 - mOff })
            {
                if (sy < 0 || sy >= src.Height) continue;
                Color c = src.GetPixel(x, sy);
                double l = Lum(c);
                if (l >= 170 && l <= 232) { rs.Add(c.R); gs.Add(c.G); bs.Add(c.B); }
            }
        }
        double br = 205, bg = 205, bb = 212;
        if (rs.Count > 0)
        {
            rs.Sort(); gs.Sort(); bs.Sort();
            int mid = rs.Count / 2;
            br = rs[mid]; bg = gs[mid]; bb = bs[mid];
        }
        double bgLum = 0.299 * br + 0.587 * bg + 0.114 * bb;

        // Scan columns strictly inside this row's left zone to find the icon cluster
        int scanL = Math.Max(0, px + 5);
        int scanR = Math.Min(src.Width - 1, px + Math.Min(pw - 20, Math.Max(120, (int)(pw * 0.22))));
        int scanW = scanR - scanL + 1;
        bool[] colInk = new bool[scanW];
        int yScan0 = ry0 + 3;
        int yScan1 = ry1 - 3;
        for (int x = scanL; x <= scanR; x++)
        {
            int hits = 0;
            for (int y = yScan0; y <= yScan1; y++)
            {
                Color c = src.GetPixel(x, y);
                if (bgLum - Lum(c) > 22.0 || ColorDist(c, br, bg, bb) > 32.0) hits++;
            }
            colInk[x - scanL] = hits >= 2;
        }

        // First ink cluster = icon; stop immediately at vertical gutter before title text
        int maxIconW = Math.Max(32, (int)Math.Round(effH * 0.94));
        int gutterThreshold = Math.Max(4, Math.Min(8, (int)Math.Round(effH * 0.055)));
        int iconL = -1, iconR = -1, emptyRun = 0;
        for (int i = 0; i < scanW; i++)
        {
            if (colInk[i])
            {
                if (iconL == -1) iconL = i;
                if (i - iconL > maxIconW) break;
                iconR = i;
                emptyRun = 0;
            }
            else if (iconL != -1)
            {
                emptyRun++;
                if (emptyRun >= gutterThreshold && (iconR - iconL) >= Math.Max(14, (int)(effH * 0.22))) break;
            }
        }

        if (iconL == -1)
        {
            iconL = 8;
            iconR = Math.Min(scanW - 1, 8 + effH);
        }

        int ix0 = scanL + iconL;
        int ix1 = scanL + iconR;

        // Tighten vertical & horizontal bounds strictly inside [ix0..ix1, yScan0..yScan1]
        int minX = ix1, maxX = ix0, minY = yScan1, maxY = yScan0;
        for (int y = yScan0; y <= yScan1; y++)
        {
            for (int x = ix0; x <= ix1; x++)
            {
                Color c = src.GetPixel(x, y);
                if (bgLum - Lum(c) > 19.0 || ColorDist(c, br, bg, bb) > 28.0)
                {
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
        }
        if (maxX < minX || maxY < minY) { minX = ix0; maxX = ix1; minY = yScan0; maxY = yScan1; }

        int bpad = 2;
        int rx = Math.Max(0, minX - bpad);
        int ry = Math.Max(0, minY - bpad);
        int rr = Math.Min(src.Width - 1, maxX + bpad);
        int rb = Math.Min(src.Height - 1, maxY + bpad);
        int rw = Math.Max(4, rr - rx + 1);
        int rh = Math.Max(4, rb - ry + 1);

        // Compute anti-aliased alpha silhouette
        double maxDist = 1.0;
        double[,] dists = new double[rw, rh];
        for (int y = 0; y < rh; y++)
        {
            for (int x = 0; x < rw; x++)
            {
                Color c = src.GetPixel(rx + x, ry + y);
                double d = Math.Max(bgLum - Lum(c), ColorDist(c, br, bg, bb) * 0.88);
                if (d < 0) d = 0;
                dists[x, y] = d;
                if (d > maxDist) maxDist = d;
            }
        }

        double denom = Math.Max(48.0, Math.Min(120.0, maxDist * 0.85));
        Bitmap patch = new Bitmap(rw, rh, PixelFormat.Format32bppArgb);
        for (int y = 0; y < rh; y++)
        {
            for (int x = 0; x < rw; x++)
            {
                double norm = (dists[x, y] - 14.0) / denom;
                if (norm < 0) norm = 0;
                if (norm > 1) norm = 1;
                norm = Math.Pow(norm, 0.72);
                int a = (int)Math.Round(norm * 255.0);
                patch.SetPixel(x, y, Color.FromArgb(a, tintR, tintG, tintB));
            }
        }

        int pad = 8;
        int innerMax = targetSize - pad * 2;
        double scale = Math.Min((double)innerMax / rw, (double)innerMax / rh);
        int dw = Math.Max(1, (int)Math.Round(rw * scale));
        int dh = Math.Max(1, (int)Math.Round(rh * scale));
        int dx = (targetSize - dw) / 2;
        int dy = (targetSize - dh) / 2;

        Bitmap dst = new Bitmap(targetSize, targetSize, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(dst))
        {
            g.Clear(Color.Transparent);
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.SmoothingMode = SmoothingMode.HighQuality;
            g.DrawImage(patch, new Rectangle(dx, dy, dw, dh), new Rectangle(0, 0, rw, rh), GraphicsUnit.Pixel);
        }
        patch.Dispose();
        return dst;
    }
}
'@

Add-Type -TypeDefinition $extractorCode -ReferencedAssemblies @("System.Drawing")

$vars = Get-Content -Raw -Encoding UTF8 $varsJsonPath | ConvertFrom-Json
$varById = @{}
foreach ($v in $vars) { $varById[$v.var_id] = $v }

$bmpCache = @{}
$panelBoundsCache = @{}

function Get-ImgBitmap($imgNum) {
    if (-not $bmpCache.ContainsKey($imgNum)) {
        $p = Join-Path $rawDir ("變數 ($imgNum).jpg")
        $bmpCache[$imgNum] = [System.Drawing.Bitmap]::FromFile($p)
    }
    return $bmpCache[$imgNum]
}

function Get-PanelBounds($imgNum, $quadKey) {
    $key = "$imgNum|$quadKey"
    if ($panelBoundsCache.ContainsKey($key)) { return $panelBoundsCache[$key] }
    $bmp = Get-ImgBitmap $imgNum
    if ($imgNum -eq 6) {
        $strips = @{
            "S0" = @(0, 58, 2400, 218)
            "S1" = @(0, 352, 2400, 318)
            "S2" = @(0, 754, 2400, 202)
            "S3" = @(0, 1082, 2400, 234)
            "S4" = @(0, 1426, 2400, 236)
            "S6" = @(0, 2130, 2400, 204)
        }
        $st = $strips[$quadKey]
        $b = New-Object VarIconExtractor+RectBox
        $b.X = $st[0]; $b.Y = $st[1]; $b.W = $st[2]; $b.H = $st[3]
        $panelBoundsCache[$key] = $b
        return $b
    }
    $quadCoords = @{
        "TL" = @(0, 0, 1200, 1200)
        "TR" = @(1200, 0, 2400, 1200)
        "BL" = @(0, 1200, 1200, 2400)
        "BR" = @(1200, 1200, 2400, 2400)
    }
    $q = $quadCoords[$quadKey]
    $b = [VarIconExtractor]::FindNonWhiteBounds($bmp, $q[0], $q[1], $q[2], $q[3])
    $panelBoundsCache[$key] = $b
    return $b
}

# Mapping: var_id -> @(imgNum, quadKey, totalRowsFloat, rowIdx)
$mappings = @()
function Add-Range($startId, $imgNum, $quadKey, $totalRows, $startRow, $count) {
    for ($i = 0; $i -lt $count; $i++) {
        $id = "var_{0:D3}" -f ($startId + $i)
        $script:mappings += ,@($id, $imgNum, $quadKey, [double]$totalRows, ($startRow + $i))
    }
}

# 藍 (61)
Add-Range 1   6  "S1" 1.0  0 1
Add-Range 2   7  "TL" 6.0  0 6
Add-Range 8   7  "TR" 6.0  0 6
Add-Range 14  7  "BL" 6.0  0 6
Add-Range 20  7  "BR" 6.0  0 6
Add-Range 26  8  "TL" 6.0  0 6
Add-Range 32  8  "TR" 6.0  0 6
Add-Range 38  11 "TL" 6.0  0 6
Add-Range 44  11 "TR" 6.0  0 6
Add-Range 50  11 "BL" 6.0  0 6
Add-Range 56  11 "BR" 6.0  0 6

# 紫 (129)
Add-Range 62  2  "TL" 6.0  0 6
Add-Range 68  2  "TR" 6.0  0 2
Add-Range 70  2  "BL" 6.0  0 6
Add-Range 76  2  "BR" 6.0  0 6
Add-Range 82  3  "TL" 6.0  0 6
Add-Range 88  3  "TR" 6.0  0 6
Add-Range 94  3  "BR" 6.0  0 6
Add-Range 100 6  "S2" 1.0  0 1
Add-Range 101 6  "S3" 1.0  0 1
Add-Range 102 6  "S4" 1.0  0 1
Add-Range 103 9  "TL" 5.0  0 4
Add-Range 107 9  "TR" 5.0  0 5
Add-Range 112 9  "BL" 6.0  0 6
Add-Range 118 9  "BR" 6.0  0 6
Add-Range 124 10 "TL" 6.0  0 6
Add-Range 130 10 "TR" 6.0  0 6
Add-Range 136 10 "BL" 6.0  0 6
Add-Range 142 10 "BR" 6.0  0 6
Add-Range 148 12 "TL" 5.0  0 5
Add-Range 153 12 "TR" 6.0  0 5
Add-Range 158 12 "BL" 6.0  0 6
Add-Range 164 12 "BR" 6.0  0 6
Add-Range 170 13 "TL" 6.0  0 6
Add-Range 176 13 "TR" 6.0  0 6
Add-Range 182 13 "BL" 5.55 1 4
Add-Range 186 13 "BR" 6.0  0 5

# 橙 (63)
Add-Range 191 1  "TL" 6.0  0 5
Add-Range 196 6  "S6" 1.0  0 1
Add-Range 197 1  "TR" 5.0  0 4
Add-Range 201 1  "BL" 6.0  0 6
Add-Range 207 1  "BR" 6.0  0 6
Add-Range 213 4  "TL" 4.0  0 4
Add-Range 217 4  "TR" 6.0  0 6
Add-Range 223 4  "BL" 6.0  0 6
Add-Range 229 4  "BR" 6.0  0 6
Add-Range 235 5  "TL" 6.0  0 6
Add-Range 241 5  "TR" 6.0  0 6
Add-Range 247 5  "BL" 5.0  3 1
Add-Range 248 6  "S0" 1.0  0 1
Add-Range 249 5  "BR" 5.0  0 4
Add-Range 253 8  "BL" 6.0  5 1

Write-Output ("Total mappings: " + $mappings.Count)

$tintMap = @{
    "藍" = @(125, 211, 252)
    "紫" = @(233, 213, 255)
    "橙" = @(253, 224, 130)
}

$cellW = 92; $cellH = 104; $cols = 16; $rowsSheet = [int][Math]::Ceiling($mappings.Count / $cols)
$sheet = New-Object System.Drawing.Bitmap(($cols * $cellW), ($rowsSheet * $cellH))
$sg = [System.Drawing.Graphics]::FromImage($sheet)
$sg.Clear([System.Drawing.Color]::FromArgb(18, 23, 34))
$font = New-Object System.Drawing.Font("Microsoft JhengHei", 7.5)
$brushWhite = [System.Drawing.Brushes]::WhiteSmoke
$penBorder = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(45, 214, 178, 94), 1)

$extractedCount = 0
for ($idx = 0; $idx -lt $mappings.Count; $idx++) {
    $m = $mappings[$idx]
    $vid = $m[0]; $imgNum = $m[1]; $qKey = $m[2]; $totR = $m[3]; $rIdx = $m[4]
    $v = $varById[$vid]
    $b = Get-PanelBounds $imgNum $qKey
    $tint = $tintMap[$v.rarity]
    $bmp = Get-ImgBitmap $imgNum
    $iconBmp = [VarIconExtractor]::ExtractRowIcon($bmp, $b.X, $b.Y, $b.W, $b.H, $totR, $rIdx, 96, $tint[0], $tint[1], $tint[2])
    $outPath = Join-Path $outVarsDir "$vid.webp"
    [WebpVplEncoder]::SaveWebpLossless($iconBmp, $outPath)
    $extractedCount++

    $cx = ($idx % $cols) * $cellW
    $cy = [int][Math]::Floor($idx / $cols) * $cellH
    $sg.DrawRectangle($penBorder, $cx, $cy, $cellW - 1, $cellH - 1)
    $sg.DrawImage($iconBmp, $cx + 12, $cy + 4, 68, 68)
    $lbl = "$vid`n$($v.name)"
    $sg.DrawString($lbl, $font, $brushWhite, (New-Object System.Drawing.RectangleF(($cx + 2), ($cy + 74), ($cellW - 4), 28)))
    $iconBmp.Dispose()
}

$sheetPath = Join-Path $rawDir "preview_variables_check.png"
$sheet.Save($sheetPath, [System.Drawing.Imaging.ImageFormat]::Png)
$sg.Dispose(); $sheet.Dispose(); $font.Dispose(); $penBorder.Dispose()

foreach ($kv in $bmpCache.GetEnumerator()) { $kv.Value.Dispose() }

# Update public/data/variables.json with icon paths
$updatedVars = @()
foreach ($v in $vars) {
    $obj = [ordered]@{
        var_id             = $v.var_id
        icon               = "assets/variables/$($v.var_id).webp"
        name               = $v.name
        rarity             = $v.rarity
        category           = $v.category
        sub_tags           = @($v.sub_tags)
        desc               = $v.desc
        trigger_timing     = $v.trigger_timing
        best_for_synergies = @($v.best_for_synergies)
    }
    $updatedVars += $obj
}
$jsonOut = $updatedVars | ConvertTo-Json -Depth 8
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($varsJsonPath, $jsonOut, $utf8NoBom)

Write-Output "Extracted: $extractedCount / $($mappings.Count)"
Write-Output "Saved contact sheet: $sheetPath"
