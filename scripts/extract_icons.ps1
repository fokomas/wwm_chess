$ErrorActionPreference = 'Stop'

$root          = if ($PSScriptRoot) { Split-Path -Parent $PSScriptRoot } else { (Resolve-Path ".").Path }
$publicDir     = Join-Path $root "public"
$itemsJsonPath = Join-Path $publicDir "data\items.json"
$synsJsonPath  = Join-Path $publicDir "data\synergies.json"
$outItemsDir   = Join-Path $publicDir "assets\items"
$outSynsDir    = Join-Path $publicDir "assets\synergies"
$previewPath   = Join-Path $root "raw_images\preview_check.png"

New-Item -ItemType Directory -Force -Path $outItemsDir | Out-Null
New-Item -ItemType Directory -Force -Path $outSynsDir  | Out-Null

$csharpCode = @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public static class WebpVplEncoder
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

        // Scale frequencies upward by lifting minimum non-zero freq until max tree depth <= maxBits
        long floor = 0;
        for (int attempt = 0; attempt < 32; attempt++)
        {
            var leaves = new List<Node>();
            for (int i = 0; i < n; i++)
            {
                if (freqs[i] > 0)
                {
                    long f = Math.Max(freqs[i], floor);
                    leaves.Add(new Node { Freq = f, Symbol = i });
                }
            }
            if (leaves.Count == 0) return lengths;
            if (leaves.Count == 1)
            {
                lengths[leaves[0].Symbol] = 1;
                return lengths;
            }

            // Build Huffman tree
            var pool = new List<Node>(leaves);
            while (pool.Count > 1)
            {
                pool.Sort((a, b) =>
                {
                    int c = a.Freq.CompareTo(b.Freq);
                    return c != 0 ? c : a.Symbol.CompareTo(b.Symbol);
                });
                Node left = pool[0];
                Node right = pool[1];
                pool.RemoveRange(0, 2);
                pool.Add(new Node
                {
                    Freq = left.Freq + right.Freq,
                    Symbol = Math.Min(left.Symbol, right.Symbol),
                    Left = left,
                    Right = right
                });
            }

            Array.Clear(lengths, 0, n);
            int deepest = 0;
            AssignDepth(pool[0], 0, lengths, ref deepest);
            if (deepest <= maxBits) return lengths;

            floor = floor == 0 ? 2 : floor * 2;
        }

        // Fallback uniform lengths (safe for <= 280 symbols with maxBits >= 9)
        int bits = 1;
        int count = 0;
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
        for (int i = 0; i < len; i++)
        {
            r = (r << 1) | ((code >> i) & 1u);
        }
        return r;
    }

    private static uint[] BuildCanonicalReversedCodes(int[] lengths)
    {
        int n = lengths.Length;
        int maxLen = 0;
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
            if (len > 0)
            {
                uint c = nextCode[len]++;
                codes[i] = ReverseBits(c, len);
            }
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
            // Unused alphabet (e.g., Distance): simple 1-symbol code for symbol 0
            bw.WriteBits(1, 1); // is_simple
            bw.WriteBits(0, 1); // num_symbols - 1 = 0
            bw.WriteBits(0, 1); // is_first_8bits = 0
            bw.WriteBits(0, 1); // symbol 0
            return new int[n];
        }

        if (nonZero.Count == 1)
        {
            int s0 = nonZero[0];
            bw.WriteBits(1, 1); // is_simple
            bw.WriteBits(0, 1); // 1 symbol
            if (s0 <= 1)
            {
                bw.WriteBits(0, 1);
                bw.WriteBits((uint)s0, 1);
            }
            else
            {
                bw.WriteBits(1, 1);
                bw.WriteBits((uint)s0, 8);
            }
            // Note: 1-symbol code reads 0 bits when decoding
            return new int[n];
        }

        if (nonZero.Count == 2)
        {
            int s0 = nonZero[0];
            int s1 = nonZero[1];
            bw.WriteBits(1, 1); // is_simple
            bw.WriteBits(1, 1); // 2 symbols
            if (s0 <= 1)
            {
                bw.WriteBits(0, 1);
                bw.WriteBits((uint)s0, 1);
            }
            else
            {
                bw.WriteBits(1, 1);
                bw.WriteBits((uint)s0, 8);
            }
            bw.WriteBits((uint)s1, 8);
            // Return synthetic lengths = 1 so caller knows to write 1 bit (0 for s0, 1 for s1)
            return null; // special marker handled by caller via special 2-sym table
        }

        int[] lengths = BuildCodeLengths(freqs, 15);
        int[] clFreqs = new int[19];
        for (int i = 0; i < n; i++) clFreqs[lengths[i]]++;

        int[] clLengths = BuildCodeLengths(clFreqs, 7);
        uint[] clCodes = BuildCanonicalReversedCodes(clLengths);

        int clNonZeroCount = 0;
        for (int i = 0; i < 19; i++) if (clLengths[i] > 0) clNonZeroCount++;

        int numClCodes = 19;
        while (numClCodes > 4 && clLengths[CodeLengthOrder[numClCodes - 1]] == 0)
            numClCodes--;

        bw.WriteBits(0, 1); // is_simple = 0 (normal prefix code)
        bw.WriteBits((uint)(numClCodes - 4), 4);
        for (int i = 0; i < numClCodes; i++)
        {
            bw.WriteBits((uint)clLengths[CodeLengthOrder[i]], 3);
        }

        bw.WriteBits(0, 1); // use max_symbol = 0 (full alphabet)
        for (int i = 0; i < n; i++)
        {
            int lenSym = lengths[i];
            if (clNonZeroCount > 1)
                bw.WriteBits(clCodes[lenSym], clLengths[lenSym]);
            // if only 1 distinct code length exists (e.g. uniform), 0 bits are read per symbol
        }

        return lengths;
    }

    private static void EncodeChannelSymbol(BitWriter bw, int sym, int[] lengths, uint[] codes, int twoSymFirst, int twoSymSecond, int nonZeroCount)
    {
        if (nonZeroCount <= 1) return; // 0 bits
        if (nonZeroCount == 2)
        {
            bw.WriteBits(sym == twoSymFirst ? 0u : 1u, 1);
            return;
        }
        bw.WriteBits(codes[sym], lengths[sym]);
    }

    public static void SaveWebpLossless(Bitmap bmp, string outPath)
    {
        int w = bmp.Width;
        int h = bmp.Height;
        int count = w * h;

        BitmapData bd = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        byte[] raw = new byte[bd.Stride * h];
        Marshal.Copy(bd.Scan0, raw, 0, raw.Length);
        bmp.UnlockBits(bd);

        byte[] gArr = new byte[count];
        byte[] rArr = new byte[count];
        byte[] bArr = new byte[count];
        byte[] aArr = new byte[count];

        int[] gFreq = new int[280];
        int[] rFreq = new int[256];
        int[] bFreq = new int[256];
        int[] aFreq = new int[256];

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

                // Apply SubtractGreen transform (type 2): r' = r - g, b' = b - g
                byte rt = (byte)((pr - pg) & 0xFF);
                byte bt = (byte)((pb - pg) & 0xFF);

                gArr[idx] = pg;
                rArr[idx] = rt;
                bArr[idx] = bt;
                aArr[idx] = pa;

                gFreq[pg]++;
                rFreq[rt]++;
                bFreq[bt]++;
                aFreq[pa]++;
                idx++;
            }
        }

        var bw = new BitWriter();
        // VP8L Header
        bw.WriteBits(0x2F, 8);
        bw.WriteBits((uint)(w - 1), 14);
        bw.WriteBits((uint)(h - 1), 14);
        bw.WriteBits(hasAlpha ? 1u : 0u, 1);
        bw.WriteBits(0, 3); // version

        // Transform: SubtractGreen (type 2), then end of transforms
        bw.WriteBits(1, 1); // transform present
        bw.WriteBits(2, 2); // SUBTRACT_GREEN
        bw.WriteBits(0, 1); // no more transforms

        // Color cache: none
        bw.WriteBits(0, 1);

        // Meta prefix codes: none
        bw.WriteBits(0, 1);

        // 5 prefix codes: Green, Red, Blue, Alpha, Distance
        int[] gLen = WritePrefixCode(bw, gFreq);
        int[] rLen = WritePrefixCode(bw, rFreq);
        int[] bLen = WritePrefixCode(bw, bFreq);
        int[] aLen = WritePrefixCode(bw, aFreq);
        WritePrefixCode(bw, new int[40]); // Distance (unused)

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

    private static int CountNonZero(int[] freqs, out int first, out int second)
    {
        int nz = 0;
        first = -1;
        second = -1;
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
}

public static class IconExtractor
{
    private static double ColorDist(Color a, double br, double bg, double bb)
    {
        double dr = a.R - br;
        double dg = a.G - bg;
        double db = a.B - bb;
        return Math.Sqrt(dr * dr + dg * dg + db * db);
    }

    public static Rectangle FindCardRect(Bitmap src, int cx0, int cy0, int cw, int ch, int whiteThresh = 244)
    {
        int x1 = cx0 + cw - 1;
        int y1 = cy0 + ch - 1;
        int top = cy0, bot = y1, left = cx0, right = x1;

        for (int y = cy0; y <= y1; y++)
        {
            int nonWhite = 0;
            for (int x = cx0 + 10; x <= x1 - 10; x += 4)
            {
                Color c = src.GetPixel(x, y);
                if (c.R < whiteThresh || c.G < whiteThresh || c.B < whiteThresh) nonWhite++;
            }
            if (nonWhite >= 3) { top = y; break; }
        }
        for (int y = y1; y >= top; y--)
        {
            int nonWhite = 0;
            for (int x = cx0 + 10; x <= x1 - 10; x += 4)
            {
                Color c = src.GetPixel(x, y);
                if (c.R < whiteThresh || c.G < whiteThresh || c.B < whiteThresh) nonWhite++;
            }
            if (nonWhite >= 3) { bot = y; break; }
        }
        for (int x = cx0; x <= x1; x++)
        {
            int nonWhite = 0;
            for (int y = top + 10; y <= bot - 10; y += 4)
            {
                Color c = src.GetPixel(x, y);
                if (c.R < whiteThresh || c.G < whiteThresh || c.B < whiteThresh) nonWhite++;
            }
            if (nonWhite >= 3) { left = x; break; }
        }
        for (int x = x1; x >= left; x--)
        {
            int nonWhite = 0;
            for (int y = top + 10; y <= bot - 10; y += 4)
            {
                Color c = src.GetPixel(x, y);
                if (c.R < whiteThresh || c.G < whiteThresh || c.B < whiteThresh) nonWhite++;
            }
            if (nonWhite >= 3) { right = x; break; }
        }
        return new Rectangle(left, top, Math.Max(10, right - left + 1), Math.Max(10, bot - top + 1));
    }

    public static Bitmap ExtractItemIcon(Bitmap src, int cx0, int cy0, int cw, int ch, int targetSize)
    {
        Rectangle card = FindCardRect(src, cx0, cy0, cw, ch, 244);

        // Estimate card background from upper-left & upper-right margins
        double br = 0, bg = 0, bb = 0; int samples = 0;
        int[] sxList = { card.Left + 10, card.Left + 20, card.Right - 10, card.Right - 20 };
        int[] syList = { card.Top + 12, card.Top + 24 };
        foreach (int sx in sxList)
            foreach (int sy in syList)
            {
                Color c = src.GetPixel(sx, sy);
                br += c.R; bg += c.G; bb += c.B; samples++;
            }
        br /= samples; bg /= samples; bb /= samples;

        int scanL = card.Left + (int)(card.Width * 0.14);
        int scanR = card.Right - (int)(card.Width * 0.14);
        int scanT = card.Top + 4;
        int scanB = card.Top + (int)(card.Height * 0.56);

        // Find active rows (pixels differing from card bg)
        bool[] activeRow = new bool[scanB - scanT + 1];
        for (int y = scanT; y <= scanB; y++)
        {
            int hits = 0;
            for (int x = scanL; x <= scanR; x++)
            {
                if (ColorDist(src.GetPixel(x, y), br, bg, bb) > 26.0) hits++;
            }
            activeRow[y - scanT] = hits >= 18;
        }

        // Find first major contiguous block (height >= 55px)
        int boxT = -1, boxB = -1;
        int curStart = -1, gap = 0;
        for (int i = 0; i < activeRow.Length; i++)
        {
            if (activeRow[i])
            {
                if (curStart == -1) curStart = i;
                gap = 0;
            }
            else if (curStart != -1)
            {
                gap++;
                if (gap >= 5)
                {
                    int runEnd = i - gap;
                    if (runEnd - curStart + 1 >= 55)
                    {
                        boxT = scanT + curStart;
                        boxB = scanT + runEnd;
                        break;
                    }
                    curStart = -1;
                }
            }
        }
        if (boxT == -1 && curStart != -1)
        {
            boxT = scanT + curStart;
            boxB = scanB;
        }
        if (boxT == -1)
        {
            boxT = card.Top + 20;
            boxB = card.Top + (int)(card.Height * 0.42);
        }

        // Find horizontal bounds within [boxT, boxB]
        int boxH = boxB - boxT + 1;
        int boxL = scanL, boxR = scanR;
        for (int x = scanL; x <= scanR; x++)
        {
            int hits = 0;
            for (int y = boxT; y <= boxB; y++)
                if (ColorDist(src.GetPixel(x, y), br, bg, bb) > 26.0) hits++;
            if (hits > boxH * 0.25) { boxL = x; break; }
        }
        for (int x = scanR; x >= boxL; x--)
        {
            int hits = 0;
            for (int y = boxT; y <= boxB; y++)
                if (ColorDist(src.GetPixel(x, y), br, bg, bb) > 26.0) hits++;
            if (hits > boxH * 0.25) { boxR = x; break; }
        }

        int boxW = boxR - boxL + 1;
        // Make square crop centered on detected frame (trim 1px outer anti-aliasing edge if large)
        int side = Math.Max(boxW, boxH);
        if (side < 70) side = 120;
        int cx = (boxL + boxR) / 2;
        int cy = (boxT + boxB) / 2;
        int cropX = Math.Max(card.Left, Math.Min(card.Right - side, cx - side / 2));
        int cropY = Math.Max(card.Top, Math.Min(card.Bottom - side, cy - side / 2));
        Rectangle cropRect = new Rectangle(cropX, cropY, side, side);

        Bitmap dst = new Bitmap(targetSize, targetSize, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(dst))
        {
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.SmoothingMode = SmoothingMode.HighQuality;
            g.CompositingQuality = CompositingQuality.HighQuality;
            g.DrawImage(src, new Rectangle(0, 0, targetSize, targetSize), cropRect, GraphicsUnit.Pixel);
        }
        return dst;
    }

    public static Bitmap ExtractSynergyIcon(Bitmap src, int cx0, int cy0, int cw, int ch, int targetSize)
    {
        Rectangle card = FindCardRect(src, cx0, cy0, cw, ch, 240);

        // Sample card background luminance from top-right inside actual card bounds
        double sumL = 0; int cntL = 0;
        for (int y = card.Top + 6; y <= card.Top + 14; y += 2)
        {
            for (int x = card.Right - 35; x <= card.Right - 10; x += 4)
            {
                Color c = src.GetPixel(x, y);
                sumL += 0.299 * c.R + 0.587 * c.G + 0.114 * c.B;
                cntL++;
            }
        }
        double bgLum = cntL > 0 ? sumL / cntL : 210.0;

        int scanL = card.Left;
        int scanR = Math.Min(card.Right - 8, card.Left + 115);
        int scanT = card.Top + 4;

        // Detect the vertical gap between header (emblem + title) and divider/body text
        int hdrEnd = -1;
        bool seenHeader = false;
        int consecutiveEmpty = 0;
        int maxHdrY = Math.Min(card.Bottom - 10, card.Top + 72);
        for (int y = scanT; y <= maxHdrY; y++)
        {
            int ink = 0;
            for (int x = card.Left + 8; x <= Math.Min(card.Right - 8, card.Left + 160); x++)
            {
                Color c = src.GetPixel(x, y);
                double l = 0.299 * c.R + 0.587 * c.G + 0.114 * c.B;
                if (bgLum - l > 20.0) ink++;
            }
            if (ink >= 3) { seenHeader = true; consecutiveEmpty = 0; }
            else if (seenHeader)
            {
                consecutiveEmpty++;
                if (consecutiveEmpty >= 4) { hdrEnd = y - consecutiveEmpty; break; }
            }
        }
        int scanB = hdrEnd > scanT + 10 ? hdrEnd : Math.Min(card.Bottom - 10, card.Top + 48);

        // Column ink activity strictly within header band [scanT, scanB]
        int scanW = scanR - scanL + 1;
        bool[] colInk = new bool[scanW];
        for (int x = scanL; x <= scanR; x++)
        {
            int hits = 0;
            for (int y = scanT; y <= scanB; y++)
            {
                Color c = src.GetPixel(x, y);
                double lum = 0.299 * c.R + 0.587 * c.G + 0.114 * c.B;
                if (bgLum - lum > 20.0) hits++;
            }
            colInk[x - scanL] = hits >= 2;
        }

        // Find first emblem group (stop on >= 5 consecutive empty columns)
        int embStart = -1, embEnd = -1, emptyRun = 0;
        for (int i = 0; i < scanW; i++)
        {
            if (colInk[i])
            {
                if (embStart == -1) embStart = i;
                embEnd = i;
                emptyRun = 0;
            }
            else if (embStart != -1)
            {
                emptyRun++;
                if (emptyRun >= 5 || (i - embStart) >= 52) break;
            }
        }

        if (embStart == -1)
        {
            embStart = 12; embEnd = 48;
        }

        int x0 = scanL + embStart;
        int x1 = scanL + embEnd;
        int minY = scanB, maxY = scanT;
        for (int y = scanT; y <= scanB; y++)
        {
            for (int x = x0; x <= x1; x++)
            {
                Color c = src.GetPixel(x, y);
                double lum = 0.299 * c.R + 0.587 * c.G + 0.114 * c.B;
                if (bgLum - lum > 18.0)
                {
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
        }
        if (maxY < minY) { minY = scanT + 4; maxY = scanB - 2; }

        int pad = 2;
        int rx = Math.Max(card.Left, x0 - pad);
        int ry = Math.Max(card.Top, minY - pad);
        int rr = Math.Min(card.Right, x1 + pad);
        int rb = Math.Min(scanB + 1, maxY + pad);
        int rw = Math.Max(4, rr - rx + 1);
        int rh = Math.Max(4, rb - ry + 1);

        // Extract clean anti-aliased alpha silhouette tinted in gilded ivory (#F0DFB0)
        Bitmap patch = new Bitmap(rw, rh, PixelFormat.Format32bppArgb);
        for (int py = 0; py < rh; py++)
        {
            for (int px = 0; px < rw; px++)
            {
                Color c = src.GetPixel(rx + px, ry + py);
                double lum = 0.299 * c.R + 0.587 * c.G + 0.114 * c.B;
                double diff = bgLum - lum;
                double alphaNorm = (diff - 12.0) / Math.Max(40.0, bgLum - 70.0);
                if (alphaNorm < 0) alphaNorm = 0;
                if (alphaNorm > 1) alphaNorm = 1;
                // Gentle gamma boost for crisp strokes
                alphaNorm = Math.Pow(alphaNorm, 0.72);
                int a = (int)Math.Round(alphaNorm * 255.0);
                patch.SetPixel(px, py, Color.FromArgb(a, 242, 224, 174));
            }
        }

        // Center aspect-preserved inside targetSize x targetSize with 6px padding
        int innerMax = targetSize - 12;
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

function Test-WebpFile($filePath, $expectedW, $expectedH) {
    $fs = [System.IO.File]::OpenRead($filePath)
    try {
        $ras = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($fs)
        $dec = Await-WinRt ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ras)) ([Windows.Graphics.Imaging.BitmapDecoder])
        if ($dec.PixelWidth -ne $expectedW -or $dec.PixelHeight -ne $expectedH) {
            throw "Unexpected WebP dimensions for $filePath : $($dec.PixelWidth)x$($dec.PixelHeight)"
        }
    } finally {
        $fs.Dispose()
    }
}

$items = Get-Content -Raw -Encoding UTF8 $itemsJsonPath | ConvertFrom-Json
$syns  = Get-Content -Raw -Encoding UTF8 $synsJsonPath  | ConvertFrom-Json

if ($items.Count -ne 58) { throw "Expected 58 items, got $($items.Count)" }
if ($syns.Count -ne 28)  { throw "Expected 28 synergies, got $($syns.Count)" }

$extractedItems = @()
$extractedSyns  = @()

# 1. 初品裝備.jpg (2 cols x 3 rows = 6) -> item_001..item_006
$bmp = [System.Drawing.Bitmap]::new((Resolve-Path (Join-Path $root "raw_images\初品裝備.jpg")).Path)
for ($idx = 0; $idx -lt 6; $idx++) {
    $r = [int][Math]::Floor($idx / 2); $c = $idx % 2
    $item = $items[$idx]
    $icon = [IconExtractor]::ExtractItemIcon($bmp, $c * 400, $r * 400, 400, 400, 96)
    $outPath = Join-Path $outItemsDir "$($item.item_id).webp"
    [WebpVplEncoder]::SaveWebpLossless($icon, $outPath)
    Test-WebpFile $outPath 96 96
    $extractedItems += [PSCustomObject]@{ Id = $item.item_id; Name = $item.name; Bitmap = $icon; Path = $outPath }
}
$bmp.Dispose()

# 2. 成品裝備.jpg (6 cols x 4 rows = 24) -> item_007..item_030
$bmp = [System.Drawing.Bitmap]::new((Resolve-Path (Join-Path $root "raw_images\成品裝備.jpg")).Path)
for ($idx = 0; $idx -lt 24; $idx++) {
    $r = [int][Math]::Floor($idx / 6); $c = $idx % 6
    $item = $items[6 + $idx]
    $icon = [IconExtractor]::ExtractItemIcon($bmp, $c * 400, $r * 400, 400, 400, 96)
    $outPath = Join-Path $outItemsDir "$($item.item_id).webp"
    [WebpVplEncoder]::SaveWebpLossless($icon, $outPath)
    Test-WebpFile $outPath 96 96
    $extractedItems += [PSCustomObject]@{ Id = $item.item_id; Name = $item.name; Bitmap = $icon; Path = $outPath }
}
$bmp.Dispose()

# 3. 前塵舊物.jpg (7 cols x 4 rows = 28) -> item_031..item_058
$bmp = [System.Drawing.Bitmap]::new((Resolve-Path (Join-Path $root "raw_images\前塵舊物.jpg")).Path)
$colW = 2400.0 / 7.0
for ($idx = 0; $idx -lt 28; $idx++) {
    $r = [int][Math]::Floor($idx / 7); $c = $idx % 7
    $cx0 = [int][Math]::Round($c * $colW)
    $cx1 = [int][Math]::Round(($c + 1) * $colW)
    $item = $items[30 + $idx]
    $icon = [IconExtractor]::ExtractItemIcon($bmp, $cx0, $r * 400, ($cx1 - $cx0), 400, 96)
    $outPath = Join-Path $outItemsDir "$($item.item_id).webp"
    [WebpVplEncoder]::SaveWebpLossless($icon, $outPath)
    Test-WebpFile $outPath 96 96
    $extractedItems += [PSCustomObject]@{ Id = $item.item_id; Name = $item.name; Bitmap = $icon; Path = $outPath }
}
$bmp.Dispose()

# 4. 聯結 (1).jpg (4 cols x 3 rows = 12) -> syn_001..syn_012
$bmp = [System.Drawing.Bitmap]::new((Resolve-Path (Join-Path $root "raw_images\聯結 (1).jpg")).Path)
for ($idx = 0; $idx -lt 12; $idx++) {
    $r = [int][Math]::Floor($idx / 4); $c = $idx % 4
    $syn = $syns[$idx]
    $icon = [IconExtractor]::ExtractSynergyIcon($bmp, $c * 400, $r * 400, 400, 400, 64)
    $outPath = Join-Path $outSynsDir "$($syn.synergy_id).webp"
    [WebpVplEncoder]::SaveWebpLossless($icon, $outPath)
    Test-WebpFile $outPath 64 64
    $extractedSyns += [PSCustomObject]@{ Id = $syn.synergy_id; Name = $syn.name; Bitmap = $icon; Path = $outPath }
}
$bmp.Dispose()

# 5. 聯結 (2).jpg (4 cols x 4 rows = 16) -> syn_013..syn_028
$bmp = [System.Drawing.Bitmap]::new((Resolve-Path (Join-Path $root "raw_images\聯結 (2).jpg")).Path)
for ($idx = 0; $idx -lt 16; $idx++) {
    $r = [int][Math]::Floor($idx / 4); $c = $idx % 4
    $syn = $syns[12 + $idx]
    $icon = [IconExtractor]::ExtractSynergyIcon($bmp, $c * 400, $r * 400, 400, 400, 64)
    $outPath = Join-Path $outSynsDir "$($syn.synergy_id).webp"
    [WebpVplEncoder]::SaveWebpLossless($icon, $outPath)
    Test-WebpFile $outPath 64 64
    $extractedSyns += [PSCustomObject]@{ Id = $syn.synergy_id; Name = $syn.name; Bitmap = $icon; Path = $outPath }
}
$bmp.Dispose()

# 6. Generate raw_images/preview_check.png (Sprite Sheet Check)
$cols = 8
$cellW = 165
$cellH = 148
$itemRows = [int][Math]::Ceiling($extractedItems.Count / $cols)
$synRows  = [int][Math]::Ceiling($extractedSyns.Count / $cols)
$headerH  = 42
$canvasW  = $cols * $cellW + 40
$canvasH  = 20 + $headerH + $itemRows * $cellH + 24 + $headerH + $synRows * 124 + 20

$sheet = [System.Drawing.Bitmap]::new($canvasW, $canvasH, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($sheet)
$g.Clear([System.Drawing.Color]::FromArgb(14, 18, 26))
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

$titleFont = [System.Drawing.Font]::new("Microsoft JhengHei", 15, [System.Drawing.FontStyle]::Bold)
$labelFont = [System.Drawing.Font]::new("Microsoft JhengHei", 9, [System.Drawing.FontStyle]::Regular)
$goldBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(232, 198, 114))
$textBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(232, 236, 242))
$subBrush  = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(148, 163, 184))
$cardBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(24, 30, 42))
$borderPen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(56, 68, 92), 1)
$sf = [System.Drawing.StringFormat]::new()
$sf.Alignment = [System.Drawing.StringAlignment]::Center

$yCur = 20
$g.DrawString("裝備圖示裁切核對 (Items: 58 · 96x96 WebP)", $titleFont, $goldBrush, 20, $yCur)
$yCur += $headerH

for ($i = 0; $i -lt $extractedItems.Count; $i++) {
    $r = [int][Math]::Floor($i / $cols); $c = $i % $cols
    $x = 20 + $c * $cellW
    $y = $yCur + $r * $cellH
    $g.FillRectangle($cardBrush, $x + 4, $y + 4, $cellW - 8, $cellH - 8)
    $g.DrawRectangle($borderPen, $x + 4, $y + 4, $cellW - 8, $cellH - 8)
    $g.DrawImage($extractedItems[$i].Bitmap, $x + [int](($cellW - 96) / 2), $y + 10, 96, 96)
    $g.DrawString($extractedItems[$i].Id, $labelFont, $subBrush, ($x + $cellW / 2), $y + 110, $sf)
    $g.DrawString($extractedItems[$i].Name, $labelFont, $textBrush, ($x + $cellW / 2), $y + 125, $sf)
    $extractedItems[$i].Bitmap.Dispose()
}

$yCur += $itemRows * $cellH + 24
$g.DrawString("聯結徽章裁切核對 (Synergies: 28 · 64x64 Transparent WebP)", $titleFont, $goldBrush, 20, $yCur)
$yCur += $headerH

for ($i = 0; $i -lt $extractedSyns.Count; $i++) {
    $r = [int][Math]::Floor($i / $cols); $c = $i % $cols
    $x = 20 + $c * $cellW
    $y = $yCur + $r * 124
    $g.FillRectangle($cardBrush, $x + 4, $y + 4, $cellW - 8, 116)
    $g.DrawRectangle($borderPen, $x + 4, $y + 4, $cellW - 8, 116)
    $g.DrawImage($extractedSyns[$i].Bitmap, $x + [int](($cellW - 64) / 2), $y + 12, 64, 64)
    $g.DrawString($extractedSyns[$i].Id, $labelFont, $subBrush, ($x + $cellW / 2), $y + 82, $sf)
    $g.DrawString($extractedSyns[$i].Name, $labelFont, $textBrush, ($x + $cellW / 2), $y + 98, $sf)
    $extractedSyns[$i].Bitmap.Dispose()
}

$sheet.Save($previewPath, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$sheet.Dispose()

$totalItemBytes = (Get-ChildItem $outItemsDir -Filter *.webp | Measure-Object Length -Sum).Sum
$totalSynBytes  = (Get-ChildItem $outSynsDir  -Filter *.webp | Measure-Object Length -Sum).Sum
Write-Output "SUCCESS! Items=$($extractedItems.Count) ($([Math]::Round($totalItemBytes/1024,1)) KB), Synergies=$($extractedSyns.Count) ($([Math]::Round($totalSynBytes/1024,1)) KB)"
Write-Output "All 86 WebP files decoded & dimension-verified via WinRT Microsoft Webp Decoder!"
Write-Output "Preview sheet saved: $previewPath"
