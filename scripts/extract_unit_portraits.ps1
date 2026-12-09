$ErrorActionPreference = 'Stop'

$root          = if ($PSScriptRoot) { Split-Path -Parent $PSScriptRoot } else { (Resolve-Path ".").Path }
$publicDir     = Join-Path $root "public"
$unitsJsonPath = Join-Path $publicDir "data\units.json"
$outUnitsDir   = Join-Path $publicDir "assets\units"
$previewPath   = Join-Path $root "raw_images\preview_units_check.png"

New-Item -ItemType Directory -Force -Path $outUnitsDir | Out-Null

$csharpCode = @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public static class WebpLosslessWriter
{
    private static readonly int[] CodeLengthOrder = {
        17, 18, 0, 1, 2, 3, 4, 5, 16, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15
    };

    private sealed class BitWriter
    {
        private readonly List<byte> _bytes = new List<byte>();
        private uint _bitBuf = 0;
        private int _bitCount = 0;

        public void WriteBits(uint val, int nBits)
        {
            if (nBits <= 0) return;
            _bitBuf |= (val & ((1u << nBits) - 1u)) << _bitCount;
            _bitCount += nBits;
            while (_bitCount >= 8)
            {
                _bytes.Add((byte)(_bitBuf & 0xFF));
                _bitBuf >>= 8;
                _bitCount -= 8;
            }
        }

        public byte[] ToArray()
        {
            if (_bitCount > 0)
            {
                _bytes.Add((byte)(_bitBuf & 0xFF));
                _bitBuf = 0;
                _bitCount = 0;
            }
            return _bytes.ToArray();
        }
    }

    private sealed class Node
    {
        public long Freq;
        public int Symbol;
        public Node Left;
        public Node Right;
    }

    private static int[] BuildCodeLengths(int[] freqs, int maxBits)
    {
        int n = freqs.Length;
        int[] lengths = new int[n];
        long floor = 0;
        for (int attempt = 0; attempt < 32; attempt++)
        {
            var leaves = new List<Node>();
            for (int i = 0; i < n; i++)
                if (freqs[i] > 0)
                    leaves.Add(new Node { Freq = Math.Max(freqs[i], floor), Symbol = i });
            if (leaves.Count == 0) return lengths;
            if (leaves.Count == 1) { lengths[leaves[0].Symbol] = 1; return lengths; }

            var pool = new List<Node>(leaves);
            while (pool.Count > 1)
            {
                pool.Sort((a, b) =>
                {
                    int c = a.Freq.CompareTo(b.Freq);
                    return c != 0 ? c : a.Symbol.CompareTo(b.Symbol);
                });
                Node left = pool[0], right = pool[1];
                pool.RemoveRange(0, 2);
                pool.Add(new Node { Freq = left.Freq + right.Freq, Symbol = Math.Min(left.Symbol, right.Symbol), Left = left, Right = right });
            }

            Array.Clear(lengths, 0, n);
            int deepest = 0;
            AssignDepth(pool[0], 0, lengths, ref deepest);
            if (deepest <= maxBits) return lengths;
            floor = floor == 0 ? 2 : floor * 2;
        }

        int bits = 1, count = 0;
        for (int i = 0; i < n; i++) if (freqs[i] > 0) count++;
        while ((1 << bits) < count) bits++;
        bits = Math.Min(bits, maxBits);
        for (int i = 0; i < n; i++) if (freqs[i] > 0) lengths[i] = bits;
        return lengths;
    }

    private static void AssignDepth(Node node, int depth, int[] lengths, ref int deepest)
    {
        if (node.Left == null && node.Right == null)
        {
            lengths[node.Symbol] = Math.Max(1, depth);
            if (lengths[node.Symbol] > deepest) deepest = lengths[node.Symbol];
            return;
        }
        if (node.Left != null) AssignDepth(node.Left, depth + 1, lengths, ref deepest);
        if (node.Right != null) AssignDepth(node.Right, depth + 1, lengths, ref deepest);
    }

    private static uint ReverseBits(uint code, int len)
    {
        uint r = 0;
        for (int i = 0; i < len; i++) r = (r << 1) | ((code >> i) & 1u);
        return r;
    }

    private static uint[] BuildCanonicalReversedCodes(int[] lengths)
    {
        int n = lengths.Length, maxLen = 0;
        for (int i = 0; i < n; i++) if (lengths[i] > maxLen) maxLen = lengths[i];
        uint[] codes = new uint[n];
        if (maxLen == 0) return codes;

        int[] blCount = new int[maxLen + 1];
        for (int i = 0; i < n; i++) if (lengths[i] > 0) blCount[lengths[i]]++;

        uint code = 0;
        uint[] nextCode = new uint[maxLen + 1];
        for (int bits = 1; bits <= maxLen; bits++)
        {
            code = (code + (uint)blCount[bits - 1]) << 1;
            nextCode[bits] = code;
        }
        for (int i = 0; i < n; i++)
        {
            int len = lengths[i];
            if (len > 0) codes[i] = ReverseBits(nextCode[len]++, len);
        }
        return codes;
    }

    private static int[] WritePrefixCode(BitWriter bw, int[] freqs)
    {
        int n = freqs.Length;
        var nonZero = new List<int>();
        for (int i = 0; i < n; i++) if (freqs[i] > 0) nonZero.Add(i);

        if (nonZero.Count == 0)
        {
            bw.WriteBits(1, 1); bw.WriteBits(0, 1); bw.WriteBits(0, 1); bw.WriteBits(0, 1);
            return new int[n];
        }
        if (nonZero.Count == 1)
        {
            int s0 = nonZero[0];
            bw.WriteBits(1, 1); bw.WriteBits(0, 1);
            if (s0 <= 1) { bw.WriteBits(0, 1); bw.WriteBits((uint)s0, 1); }
            else { bw.WriteBits(1, 1); bw.WriteBits((uint)s0, 8); }
            return new int[n];
        }
        if (nonZero.Count == 2)
        {
            int s0 = nonZero[0], s1 = nonZero[1];
            bw.WriteBits(1, 1); bw.WriteBits(1, 1);
            if (s0 <= 1) { bw.WriteBits(0, 1); bw.WriteBits((uint)s0, 1); }
            else { bw.WriteBits(1, 1); bw.WriteBits((uint)s0, 8); }
            bw.WriteBits((uint)s1, 8);
            return null;
        }

        int[] lengths = BuildCodeLengths(freqs, 15);
        int[] clFreqs = new int[19];
        for (int i = 0; i < n; i++) clFreqs[lengths[i]]++;
        int[] clLengths = BuildCodeLengths(clFreqs, 7);
        uint[] clCodes = BuildCanonicalReversedCodes(clLengths);

        int clNonZeroCount = 0;
        for (int i = 0; i < 19; i++) if (clLengths[i] > 0) clNonZeroCount++;

        int numClCodes = 19;
        while (numClCodes > 4 && clLengths[CodeLengthOrder[numClCodes - 1]] == 0) numClCodes--;

        bw.WriteBits(0, 1);
        bw.WriteBits((uint)(numClCodes - 4), 4);
        for (int i = 0; i < numClCodes; i++) bw.WriteBits((uint)clLengths[CodeLengthOrder[i]], 3);
        bw.WriteBits(0, 1);
        for (int i = 0; i < n; i++)
            if (clNonZeroCount > 1) bw.WriteBits(clCodes[lengths[i]], clLengths[lengths[i]]);
        return lengths;
    }

    private static void EncodeChannelSymbol(BitWriter bw, int sym, int[] lengths, uint[] codes, int s0, int s1, int nz)
    {
        if (nz <= 1) return;
        if (nz == 2) { bw.WriteBits(sym == s0 ? 0u : 1u, 1); return; }
        bw.WriteBits(codes[sym], lengths[sym]);
    }

    private static int CountNonZero(int[] freqs, out int first, out int second)
    {
        int nz = 0; first = -1; second = -1;
        for (int i = 0; i < freqs.Length; i++)
        {
            if (freqs[i] > 0)
            {
                if (nz == 0) first = i;
                else if (nz == 1) second = i;
                nz++;
            }
        }
        return nz;
    }

    public static void SaveWebpLossless(Bitmap bmp, string outPath)
    {
        int w = bmp.Width, h = bmp.Height, count = w * h;
        BitmapData bd = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        byte[] raw = new byte[bd.Stride * h];
        Marshal.Copy(bd.Scan0, raw, 0, raw.Length);
        bmp.UnlockBits(bd);

        byte[] gArr = new byte[count], rArr = new byte[count], bArr = new byte[count], aArr = new byte[count];
        int[] gFreq = new int[280], rFreq = new int[256], bFreq = new int[256], aFreq = new int[256];
        bool hasAlpha = false;
        int idx = 0;
        for (int y = 0; y < h; y++)
        {
            int rowOff = y * bd.Stride;
            for (int x = 0; x < w; x++)
            {
                byte pb = raw[rowOff + x * 4 + 0];
                byte pg = raw[rowOff + x * 4 + 1];
                byte pr = raw[rowOff + x * 4 + 2];
                byte pa = raw[rowOff + x * 4 + 3];
                if (pa != 255) hasAlpha = true;
                byte rt = (byte)((pr - pg) & 0xFF);
                byte bt = (byte)((pb - pg) & 0xFF);
                gArr[idx] = pg; rArr[idx] = rt; bArr[idx] = bt; aArr[idx] = pa;
                gFreq[pg]++; rFreq[rt]++; bFreq[bt]++; aFreq[pa]++;
                idx++;
            }
        }

        var bw = new BitWriter();
        bw.WriteBits(0x2F, 8);
        bw.WriteBits((uint)(w - 1), 14);
        bw.WriteBits((uint)(h - 1), 14);
        bw.WriteBits(hasAlpha ? 1u : 0u, 1);
        bw.WriteBits(0, 3);
        bw.WriteBits(1, 1); bw.WriteBits(2, 2); bw.WriteBits(0, 1);
        bw.WriteBits(0, 1);
        bw.WriteBits(0, 1);

        int[] gLen = WritePrefixCode(bw, gFreq);
        int[] rLen = WritePrefixCode(bw, rFreq);
        int[] bLen = WritePrefixCode(bw, bFreq);
        int[] aLen = WritePrefixCode(bw, aFreq);
        WritePrefixCode(bw, new int[40]);

        uint[] gCodes = gLen != null ? BuildCanonicalReversedCodes(gLen) : null;
        uint[] rCodes = rLen != null ? BuildCanonicalReversedCodes(rLen) : null;
        uint[] bCodes = bLen != null ? BuildCanonicalReversedCodes(bLen) : null;
        uint[] aCodes = aLen != null ? BuildCanonicalReversedCodes(aLen) : null;

        int g0, g1, r0, r1, b0, b1, a0, a1;
        int gNz = CountNonZero(gFreq, out g0, out g1);
        int rNz = CountNonZero(rFreq, out r0, out r1);
        int bNz = CountNonZero(bFreq, out b0, out b1);
        int aNz = CountNonZero(aFreq, out a0, out a1);

        for (int i = 0; i < count; i++)
        {
            EncodeChannelSymbol(bw, gArr[i], gLen, gCodes, g0, g1, gNz);
            EncodeChannelSymbol(bw, rArr[i], rLen, rCodes, r0, r1, rNz);
            EncodeChannelSymbol(bw, bArr[i], bLen, bCodes, b0, b1, bNz);
            EncodeChannelSymbol(bw, aArr[i], aLen, aCodes, a0, a1, aNz);
        }

        byte[] payload = bw.ToArray();
        uint pad = (uint)(payload.Length & 1);
        uint riffSize = 4u + 8u + (uint)payload.Length + pad;

        using (var fs = new FileStream(outPath, FileMode.Create, FileAccess.Write))
        using (var wtr = new BinaryWriter(fs))
        {
            wtr.Write(new byte[] { (byte)'R', (byte)'I', (byte)'F', (byte)'F' });
            wtr.Write(riffSize);
            wtr.Write(new byte[] { (byte)'W', (byte)'E', (byte)'B', (byte)'P' });
            wtr.Write(new byte[] { (byte)'V', (byte)'P', (byte)'8', (byte)'L' });
            wtr.Write((uint)payload.Length);
            wtr.Write(payload);
            if (pad == 1) wtr.Write((byte)0);
        }
    }
}

public static class UnitPortraitProcessor
{
    public static Rectangle FindCardRectInCell(Bitmap bmp, int cx0, int cy0, int cw, int ch)
    {
        int x1 = Math.Min(bmp.Width - 1, cx0 + cw - 1);
        int y1 = Math.Min(bmp.Height - 1, cy0 + ch - 1);
        int top = cy0, bot = y1, left = cx0, right = x1;
        for (int y = cy0; y <= y1; y++)
        {
            int nw = 0; for (int x = cx0 + 8; x <= x1 - 8; x += 4) { var p = bmp.GetPixel(x, y); if (p.R < 242 || p.G < 242 || p.B < 242) nw++; }
            if (nw >= 3) { top = y; break; }
        }
        for (int y = y1; y >= top; y--)
        {
            int nw = 0; for (int x = cx0 + 8; x <= x1 - 8; x += 4) { var p = bmp.GetPixel(x, y); if (p.R < 242 || p.G < 242 || p.B < 242) nw++; }
            if (nw >= 3) { bot = y; break; }
        }
        for (int x = cx0; x <= x1; x++)
        {
            int nw = 0; for (int y = top + 8; y <= bot - 8; y += 4) { var p = bmp.GetPixel(x, y); if (p.R < 242 || p.G < 242 || p.B < 242) nw++; }
            if (nw >= 3) { left = x; break; }
        }
        for (int x = x1; x >= left; x--)
        {
            int nw = 0; for (int y = top + 8; y <= bot - 8; y += 4) { var p = bmp.GetPixel(x, y); if (p.R < 242 || p.G < 242 || p.B < 242) nw++; }
            if (nw >= 3) { right = x; break; }
        }
        return new Rectangle(left, top, Math.Max(10, right - left + 1), Math.Max(10, bot - top + 1));
    }

    private static List<int[]> GetWhiteRuns(Bitmap bmp, int y, int xMin, int xMax)
    {
        var runs = new List<int[]>();
        int rs = -1;
        for (int x = xMin; x <= xMax; x++)
        {
            var p = bmp.GetPixel(x, y);
            bool w = (p.R >= 231 && p.G >= 231 && p.B >= 231);
            if (w) { if (rs == -1) rs = x; }
            else if (rs != -1)
            {
                int len = x - rs;
                if (len >= 45 && len <= 115) runs.Add(new int[] { rs, x - 1 });
                rs = -1;
            }
        }
        if (rs != -1)
        {
            int len = xMax + 1 - rs;
            if (len >= 45 && len <= 115) runs.Add(new int[] { rs, xMax });
        }
        return runs;
    }

    public static List<Rectangle> FindPortraits(Bitmap bmp, Rectangle card)
    {
        int yStart = card.Top + Math.Min(130, (int)(card.Height * 0.35));
        int yEnd = card.Bottom;
        int xMin = card.Left + 1;
        int xMax = card.Right - 1;

        var runsByRow = new Dictionary<int, List<int[]>>();
        for (int y = yStart; y <= yEnd; y++)
        {
            var runs = GetWhiteRuns(bmp, y, xMin, xMax);
            if (runs.Count > 0) runsByRow[y] = runs;
        }

        var rawTiles = new List<Rectangle>();
        for (int y = yStart; y <= yEnd - 10; y++)
        {
            if (!runsByRow.ContainsKey(y)) continue;
            foreach (var rt in runsByRow[y])
            {
                int x0 = rt[0], x1 = rt[1], w = x1 - x0 + 1;
                bool isCont = false;
                for (int py = y - 1; py >= Math.Max(yStart, y - 4); py--)
                {
                    if (!runsByRow.ContainsKey(py)) continue;
                    foreach (var pr in runsByRow[py])
                    {
                        if (Math.Abs(pr[0] - x0) <= 6 && Math.Abs(pr[1] - x1) <= 6) { isCont = true; break; }
                    }
                    if (isCont) break;
                }
                if (isCont) continue;

                int foundBot = -1;
                for (int yb = y + 10; yb <= Math.Min(yEnd, y + 30); yb++)
                {
                    if (!runsByRow.ContainsKey(yb)) continue;
                    foreach (var rb in runsByRow[yb])
                    {
                        if (Math.Abs(rb[0] - x0) <= 6 && Math.Abs(rb[1] - x1) <= 6)
                        {
                            foundBot = yb;
                            x0 = Math.Min(x0, rb[0]);
                            x1 = Math.Max(x1, rb[1]);
                            w = x1 - x0 + 1;
                            break;
                        }
                    }
                    if (foundBot != -1) break;
                }
                if (foundBot == -1) continue;

                int portY = y - w;
                if (portY < card.Top + 40) continue;
                // Inset 1px on all sides to keep portrait super clean without outer hairline
                var rect = new Rectangle(x0 + 1, portY + 1, Math.Max(10, w - 2), Math.Max(10, w - 2));

                int overlapIdx = -1;
                for (int k = 0; k < rawTiles.Count; k++)
                {
                    var ex = rawTiles[k];
                    int interL = Math.Max(ex.Left, rect.Left);
                    int interR = Math.Min(ex.Right, rect.Right);
                    int interT = Math.Max(ex.Top, rect.Top);
                    int interB = Math.Min(ex.Bottom, rect.Bottom);
                    if (interR - interL > 15 && interB - interT > 15) { overlapIdx = k; break; }
                }
                if (overlapIdx >= 0)
                {
                    if (rect.Width > rawTiles[overlapIdx].Width) rawTiles[overlapIdx] = rect;
                }
                else
                {
                    rawTiles.Add(rect);
                }
            }
        }

        rawTiles.Sort((a, b) =>
        {
            if (Math.Abs(a.Y - b.Y) > 25) return a.Y.CompareTo(b.Y);
            return a.X.CompareTo(b.X);
        });
        return rawTiles;
    }

    public static byte[] ComputeThumb24(Bitmap bmp, Rectangle rect)
    {
        using (var tb = new Bitmap(24, 24, PixelFormat.Format32bppArgb))
        using (var g = Graphics.FromImage(tb))
        {
            g.InterpolationMode = InterpolationMode.HighQualityBilinear;
            g.DrawImage(bmp, new Rectangle(0, 0, 24, 24), rect, GraphicsUnit.Pixel);
            var vec = new byte[24 * 24 * 3];
            int k = 0;
            for (int y = 0; y < 24; y++)
                for (int x = 0; x < 24; x++)
                {
                    var p = tb.GetPixel(x, y);
                    vec[k++] = p.R; vec[k++] = p.G; vec[k++] = p.B;
                }
            return vec;
        }
    }

    public static double Rmse(byte[] a, byte[] b)
    {
        double sum = 0;
        for (int i = 0; i < a.Length; i++)
        {
            double d = a[i] - b[i];
            sum += d * d;
        }
        return Math.Sqrt(sum / a.Length);
    }

    public static Bitmap CropResize96(Bitmap bmp, Rectangle rect)
    {
        Bitmap dst = new Bitmap(96, 96, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(dst))
        {
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.SmoothingMode = SmoothingMode.HighQuality;
            g.CompositingQuality = CompositingQuality.HighQuality;
            g.DrawImage(bmp, new Rectangle(0, 0, 96, 96), rect, GraphicsUnit.Pixel);
        }
        return dst;
    }
}
'@

Add-Type -TypeDefinition $csharpCode -ReferencedAssemblies @("System.Drawing")
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime] | Out-Null

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
function Await-WinRt($op, $resultType) {
    $m = $asTaskGeneric.MakeGenericMethod($resultType)
    $t = $m.Invoke($null, @($op))
    $t.Wait()
    return $t.Result
}
function Test-Webp96($filePath) {
    $fs = [System.IO.File]::OpenRead($filePath)
    try {
        $ras = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($fs)
        $dec = Await-WinRt ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ras)) ([Windows.Graphics.Imaging.BitmapDecoder])
        if ($dec.PixelWidth -ne 96 -or $dec.PixelHeight -ne 96) {
            throw "Unexpected WebP dimensions for $filePath : $($dec.PixelWidth)x$($dec.PixelHeight)"
        }
    } finally { $fs.Dispose() }
}

# Panel map across the 4 images
$panelSpecs = @(
    @{ File="聯結圖版 (1).jpg"; Syn="聚傷";     Row=0; Col=0; HasDaimian=$true;  HasMujuan=$false },
    @{ File="聯結圖版 (1).jpg"; Syn="氣海";     Row=0; Col=1; HasDaimian=$true;  HasMujuan=$false },
    @{ File="聯結圖版 (1).jpg"; Syn="奇謀";     Row=0; Col=2; HasDaimian=$true;  HasMujuan=$false },
    @{ File="聯結圖版 (1).jpg"; Syn="甲士";     Row=1; Col=0; HasDaimian=$true;  HasMujuan=$false },
    @{ File="聯結圖版 (1).jpg"; Syn="天下司南"; Row=1; Col=1; HasDaimian=$false; HasMujuan=$false },
    @{ File="聯結圖版 (1).jpg"; Syn="三身相";   Row=1; Col=2; HasDaimian=$false; HasMujuan=$false },
    @{ File="聯結圖版 (1).jpg"; Syn="鳶影隨身"; Row=2; Col=0; HasDaimian=$false; HasMujuan=$false },
    @{ File="聯結圖版 (1).jpg"; Syn="鵝霸";     Row=2; Col=1; HasDaimian=$false; HasMujuan=$false },
    @{ File="聯結圖版 (1).jpg"; Syn="好彩頭";   Row=2; Col=2; HasDaimian=$false; HasMujuan=$false },

    @{ File="聯結圖版 (2).jpg"; Syn="聚寶盆";   Row=0; Col=0; HasDaimian=$false; HasMujuan=$false },

    @{ File="聯結圖版 (3).jpg"; Syn="滅世之歡"; Row=0; Col=0; HasDaimian=$false; HasMujuan=$false },
    @{ File="聯結圖版 (3).jpg"; Syn="邪氣入體"; Row=0; Col=1; HasDaimian=$false; HasMujuan=$false },
    @{ File="聯結圖版 (3).jpg"; Syn="易體";     Row=0; Col=2; HasDaimian=$true;  HasMujuan=$false },
    @{ File="聯結圖版 (3).jpg"; Syn="天工造物"; Row=1; Col=0; HasDaimian=$false; HasMujuan=$false },
    @{ File="聯結圖版 (3).jpg"; Syn="山河永固"; Row=1; Col=1; HasDaimian=$true;  HasMujuan=$false },
    @{ File="聯結圖版 (3).jpg"; Syn="浪淘沙";   Row=1; Col=2; HasDaimian=$true;  HasMujuan=$false },
    @{ File="聯結圖版 (3).jpg"; Syn="風雲際會"; Row=2; Col=0; HasDaimian=$true;  HasMujuan=$false },
    @{ File="聯結圖版 (3).jpg"; Syn="仙鄉宴";   Row=2; Col=1; HasDaimian=$true;  HasMujuan=$false },
    @{ File="聯結圖版 (3).jpg"; Syn="汴京行";   Row=2; Col=2; HasDaimian=$true;  HasMujuan=$true  },

    @{ File="聯結圖版 (4).jpg"; Syn="邊關月";   Row=0; Col=0; HasDaimian=$true;  HasMujuan=$false },
    @{ File="聯結圖版 (4).jpg"; Syn="千機並驅"; Row=0; Col=1; HasDaimian=$true;  HasMujuan=$false },
    @{ File="聯結圖版 (4).jpg"; Syn="鐵壁";     Row=0; Col=2; HasDaimian=$true;  HasMujuan=$false },
    @{ File="聯結圖版 (4).jpg"; Syn="戍鎧";     Row=1; Col=0; HasDaimian=$true;  HasMujuan=$false },
    @{ File="聯結圖版 (4).jpg"; Syn="烈刀";     Row=1; Col=1; HasDaimian=$true;  HasMujuan=$false },
    @{ File="聯結圖版 (4).jpg"; Syn="血隱";     Row=1; Col=2; HasDaimian=$true;  HasMujuan=$false },
    @{ File="聯結圖版 (4).jpg"; Syn="暗行";     Row=2; Col=0; HasDaimian=$true;  HasMujuan=$false },
    @{ File="聯結圖版 (4).jpg"; Syn="飛芒";     Row=2; Col=1; HasDaimian=$true;  HasMujuan=$true  },
    @{ File="聯結圖版 (4).jpg"; Syn="穿雲";     Row=2; Col=2; HasDaimian=$true;  HasMujuan=$false }
)

$units = Get-Content -Raw -Encoding UTF8 $unitsJsonPath | ConvertFrom-Json
# Build 61 base characters
$baseCharMap = @{}
foreach ($u in $units) {
    $base = $u.name -replace '（.*）',''
    if (-not $baseCharMap.ContainsKey($base)) {
        $baseCharMap[$base] = [PSCustomObject]@{
            BaseName = $base
            Cost = [int]$u.cost
            Synergies = [System.Collections.Generic.HashSet[string]]::new()
            UnitRecords = @()
            Occurrences = @()
        }
    }
    $baseCharMap[$base].UnitRecords += $u
    foreach ($sn in $u.synergies) { [void]$baseCharMap[$base].Synergies.Add($sn) }
}
Write-Output "Loaded $($units.Count) unit records => $($baseCharMap.Count) unique base characters."

# Load bitmaps and extract raw candidate tiles per synergy
$bitmaps = @{}
$xs = @(0, 533, 1067, 1600)
$ys = @(0, 533, 1067, 1600)

$panelData = @()
$mujuanTiles = @()

foreach ($ps in $panelSpecs) {
    $fpath = (Resolve-Path (Join-Path $root "raw_images\$($ps.File)")).Path
    if (-not $bitmaps.ContainsKey($ps.File)) {
        $bitmaps[$ps.File] = [System.Drawing.Bitmap]::new($fpath)
    }
    $bmp = $bitmaps[$ps.File]
    $cx0 = $xs[$ps.Col]; $cw = $xs[$ps.Col + 1] - $cx0
    $cy0 = $ys[$ps.Row]; $ch = $ys[$ps.Row + 1] - $cy0
    $card = [UnitPortraitProcessor]::FindCardRectInCell($bmp, $cx0, $cy0, $cw, $ch)
    $tiles = [UnitPortraitProcessor]::FindPortraits($bmp, $card)

    $charsInSyn = @($baseCharMap.Values | Where-Object { $_.Synergies.Contains($ps.Syn) } | Sort-Object Cost, BaseName)
    $expectedTotal = $charsInSyn.Count + $(if ($ps.HasDaimian) { 1 } else { 0 }) + $(if ($ps.HasMujuan) { 1 } else { 0 })
    if ($tiles.Count -ne $expectedTotal) {
        throw "Tile count mismatch on $($ps.Syn) ($($ps.File)): detected $($tiles.Count), expected $expectedTotal"
    }

    $startIdx = 0
    if ($ps.HasMujuan) {
        $mujuanTiles += [PSCustomObject]@{ Syn=$ps.Syn; Bitmap=$bmp; Rect=$tiles[0]; Vec=[UnitPortraitProcessor]::ComputeThumb24($bmp, $tiles[0]) }
        $startIdx = 1
    }
    $endIdx = $tiles.Count - $(if ($ps.HasDaimian) { 1 } else { 0 }) - 1
    $shopTiles = @()
    for ($i = $startIdx; $i -le $endIdx; $i++) {
        $rect = $tiles[$i]
        $shopTiles += [PSCustomObject]@{
            Syn = $ps.Syn
            File = $ps.File
            Bitmap = $bmp
            Rect = $rect
            Area = $rect.Width * $rect.Height
            Vec = [UnitPortraitProcessor]::ComputeThumb24($bmp, $rect)
            AssignedChar = $null
        }
    }

    # Group chars and tiles by sorted cost buckets
    $costGroups = $charsInSyn | Group-Object Cost | Sort-Object { [int]$_.Name }
    $tileOffset = 0
    $buckets = @()
    foreach ($cg in $costGroups) {
        $cnt = $cg.Count
        $bTiles = @($shopTiles[$tileOffset..($tileOffset + $cnt - 1)])
        $bChars = @($cg.Group | ForEach-Object { $_.BaseName })
        $buckets += [PSCustomObject]@{
            Syn = $ps.Syn
            Cost = [int]$cg.Name
            Chars = $bChars
            Tiles = $bTiles
            Resolved = $false
        }
        $tileOffset += $cnt
    }
    $panelData += [PSCustomObject]@{ Syn=$ps.Syn; Buckets=$buckets }
}

# Check 0-cost 木鳶 consistency between 汴京行 & 飛芒
$mujuanRmse = [UnitPortraitProcessor]::Rmse($mujuanTiles[0].Vec, $mujuanTiles[1].Vec)
Write-Output ("Cross-check 0-cost 木鳶 (汴京行 vs 飛芒) RMSE = {0:F2}" -f $mujuanRmse)

# Iterative constraint propagation + min-RMSE bipartite assignment
$refVec = @{} # BaseName -> byte[]

# Pass 1: all single-element buckets immediately pin RefVec
foreach ($pd in $panelData) {
    foreach ($b in $pd.Buckets) {
        if ($b.Chars.Count -eq 1) {
            $ch = $b.Chars[0]
            $b.Tiles[0].AssignedChar = $ch
            $b.Resolved = $true
            if (-not $refVec.ContainsKey($ch)) { $refVec[$ch] = $b.Tiles[0].Vec }
            $baseCharMap[$ch].Occurrences += $b.Tiles[0]
        }
    }
}
Write-Output "Pass 1 (unique cost buckets): pinned $($refVec.Count) / $($baseCharMap.Count) characters."

# Helper to get all permutations for small bucket (max size in any same-cost bucket is 4!)
function Get-Permutations($n) {
    if ($n -eq 1) { return @(,@(0)) }
    if ($n -eq 2) { return @(@(0,1), @(1,0)) }
    if ($n -eq 3) { return @(@(0,1,2),@(0,2,1),@(1,0,2),@(1,2,0),@(2,0,1),@(2,1,0)) }
    $res = @()
    function Perm($arr, $l) {
        if ($l -eq $arr.Count - 1) { return @(,$arr.Clone()) }
        $out = @()
        for ($i = $l; $i -lt $arr.Count; $i++) {
            $t = $arr[$l]; $arr[$l] = $arr[$i]; $arr[$i] = $t
            $out += Perm $arr ($l + 1)
            $t = $arr[$l]; $arr[$l] = $arr[$i]; $arr[$i] = $t
        }
        return $out
    }
    return (Perm @(0..($n-1)) 0)
}

for ($iter = 0; $iter -lt 10; $iter++) {
    $changed = $false
    foreach ($pd in $panelData) {
        foreach ($b in $pd.Buckets) {
            if ($b.Resolved) { continue }
            $knownCount = @($b.Chars | Where-Object { $refVec.ContainsKey($_) }).Count
            if ($knownCount -ge $b.Chars.Count - 1 -and $knownCount -gt 0) {
                $n = $b.Chars.Count
                $perms = Get-Permutations $n
                $bestScore = [double]::MaxValue
                $bestPerm = $null
                foreach ($p in $perms) {
                    $score = 0.0
                    for ($k = 0; $k -lt $n; $k++) {
                        $ch = $b.Chars[$k]
                        if ($refVec.ContainsKey($ch)) {
                            $score += [UnitPortraitProcessor]::Rmse($refVec[$ch], $b.Tiles[$p[$k]].Vec)
                        }
                    }
                    if ($score -lt $bestScore) { $bestScore = $score; $bestPerm = $p }
                }
                for ($k = 0; $k -lt $n; $k++) {
                    $ch = $b.Chars[$k]
                    $tile = $b.Tiles[$bestPerm[$k]]
                    $tile.AssignedChar = $ch
                    if (-not $refVec.ContainsKey($ch)) { $refVec[$ch] = $tile.Vec }
                    $baseCharMap[$ch].Occurrences += $tile
                }
                $b.Resolved = $true
                $changed = $true
            }
        }
    }
    if (-not $changed) { break }
}

$unresolved = @($panelData | ForEach-Object { $_.Buckets } | Where-Object { -not $_.Resolved })
Write-Output "After propagation: pinned $($refVec.Count) / $($baseCharMap.Count) characters | unresolved buckets=$($unresolved.Count)"

# If any mutual 2-cycles remain (where 2 chars share 2 synergies with same cost), solve jointly across buckets!
if ($unresolved.Count -gt 0) {
    foreach ($ub in $unresolved) {
        Write-Output "  Unresolved bucket: $($ub.Syn) cost=$($ub.Cost) chars=$($ub.Chars -join ',')"
    }
    throw "Unresolved buckets remain!"
}

# Cross-check RMSE across all occurrences of each character
$maxRmse = 0.0
$anomalies = @()
foreach ($kv in ($baseCharMap.GetEnumerator() | Sort-Object Key)) {
    $occs = $kv.Value.Occurrences
    if ($occs.Count -gt 1) {
        $v0 = $occs[0].Vec
        for ($i = 1; $i -lt $occs.Count; $i++) {
            $r = [UnitPortraitProcessor]::Rmse($v0, $occs[$i].Vec)
            if ($r -gt $maxRmse) { $maxRmse = $r }
            if ($r -gt 38.0) {
                $anomalies += ("$($kv.Key): $($occs[0].Syn) vs $($occs[$i].Syn) RMSE={0:F2}" -f $r)
            }
        }
    }
}
Write-Output ("Cross-synergy portrait consistency check: Max RMSE={0:F2}, Anomalies={1}" -f $maxRmse, $anomalies.Count)
if ($anomalies.Count -gt 0) { $anomalies | ForEach-Object { Write-Output "  WARN: $_" } }

# Export highest-resolution portrait per unit_id -> public/assets/units/unit_xxx.webp
$previewItems = @()
foreach ($u in $units) {
    $base = $u.name -replace '（.*）',''
    $best = $baseCharMap[$base].Occurrences | Sort-Object Area -Descending | Select-Object -First 1
    $bmp96 = [UnitPortraitProcessor]::CropResize96($best.Bitmap, $best.Rect)
    $outPath = Join-Path $outUnitsDir "$($u.unit_id).webp"
    [WebpLosslessWriter]::SaveWebpLossless($bmp96, $outPath)
    Test-Webp96 $outPath
    $previewItems += [PSCustomObject]@{
        UnitId = $u.unit_id
        Name = $u.name
        Cost = $u.cost
        SrcSyn = $best.Syn
        SrcSize = "$($best.Rect.Width)x$($best.Rect.Height)"
        Bitmap = $bmp96
    }
}

# Generate raw_images/preview_units_check.png (68 units, 8 columns)
$cols = 8
$cellW = 165
$cellH = 152
$rows = [int][Math]::Ceiling($previewItems.Count / $cols)
$canvasW = $cols * $cellW + 40
$canvasH = 66 + $rows * $cellH + 20

$sheet = [System.Drawing.Bitmap]::new($canvasW, $canvasH, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($sheet)
$g.Clear([System.Drawing.Color]::FromArgb(14, 18, 26))
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

$titleFont = [System.Drawing.Font]::new("Microsoft JhengHei", 15, [System.Drawing.FontStyle]::Bold)
$labelFont = [System.Drawing.Font]::new("Microsoft JhengHei", 9, [System.Drawing.FontStyle]::Regular)
$subFont   = [System.Drawing.Font]::new("Microsoft JhengHei", 8, [System.Drawing.FontStyle]::Regular)
$goldBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(232, 198, 114))
$textBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(232, 236, 242))
$subBrush  = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(148, 163, 184))
$cardBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(24, 30, 42))
$borderPen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(56, 68, 92), 1)
$sf = [System.Drawing.StringFormat]::new()
$sf.Alignment = [System.Drawing.StringAlignment]::Center

$g.DrawString("弈子頭像裁切與配對核對 (Units: $($previewItems.Count) · 96x96 WebP)", $titleFont, $goldBrush, 20, 18)

for ($i = 0; $i -lt $previewItems.Count; $i++) {
    $it = $previewItems[$i]
    $r = [int][Math]::Floor($i / $cols); $c = $i % $cols
    $x = 20 + $c * $cellW
    $y = 58 + $r * $cellH
    $g.FillRectangle($cardBrush, $x + 4, $y + 4, $cellW - 8, $cellH - 8)
    $g.DrawRectangle($borderPen, $x + 4, $y + 4, $cellW - 8, $cellH - 8)
    $g.DrawImage($it.Bitmap, $x + [int](($cellW - 96) / 2), $y + 10, 96, 96)
    $g.DrawString("$($it.UnitId) · $($it.Cost)費", $subFont, $subBrush, ($x + $cellW / 2), $y + 109, $sf)
    $g.DrawString($it.Name, $labelFont, $textBrush, ($x + $cellW / 2), $y + 123, $sf)
    $it.Bitmap.Dispose()
}

$sheet.Save($previewPath, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $sheet.Dispose()
foreach ($b in $bitmaps.Values) { $b.Dispose() }

$totalBytes = (Get-ChildItem $outUnitsDir -Filter *.webp | Measure-Object Length -Sum).Sum
Write-Output "SUCCESS! Exported $($previewItems.Count) unit WebPs ($([Math]::Round($totalBytes/1024, 1)) KB), all decoded & verified 96x96!"
Write-Output "Preview sheet: $previewPath"
