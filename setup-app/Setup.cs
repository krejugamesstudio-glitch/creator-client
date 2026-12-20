// Creator Client - instalator (styl "jasny").
// A small window that downloads the real installer of the newest release from GitHub, checks its SHA-512
// against latest.yml, and runs it silently (/S /D=folder), showing the progress with 20 squares.
// Written for C# 5 so the csc.exe that ships with Windows (.NET Framework 4) can build it.
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Threading;
using System.Windows.Forms;

static class Program
{
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    [STAThread]
    static int Main(string[] args)
    {
        // --render <state> <progress> <file.png>: draw one picture of the window and quit (used to check the look)
        if (args.Length >= 4 && args[0] == "--render")
        {
            Look.Render(args[1], float.Parse(args[2], System.Globalization.CultureInfo.InvariantCulture), args[3]);
            return 0;
        }
        // --check-download: download and verify the newest installer, without running it
        if (args.Length >= 1 && args[0] == "--check-download")
        {
            try { string f = Installer.Download(delegate (float p, string s) { }); Console.WriteLine("ok " + f); return 0; }
            catch (Exception e) { Console.WriteLine("error " + e.Message); return 1; }
        }
        try { SetProcessDPIAware(); } catch { }
        Application.EnableVisualStyles();
        Application.Run(new SetupForm());
        return 0;
    }
}

// ---------------------------------------------------------------------------------------------------------------
// Download, check and install
static class Installer
{
    public const string Repo = "krejugamesstudio-glitch/creator-client";
    public const string AppName = "Creator Launcher";
    public delegate void Progress(float p, string status);

    static HttpWebRequest Request(string url)
    {
        HttpWebRequest r = (HttpWebRequest)WebRequest.Create(url);
        r.UserAgent = "CreatorClientSetup";
        r.AllowAutoRedirect = true;
        r.Timeout = 30000;
        r.ReadWriteTimeout = 30000;
        return r;
    }

    static string GetText(string url)
    {
        using (WebResponse resp = Request(url).GetResponse())
        using (StreamReader sr = new StreamReader(resp.GetResponseStream()))
            return sr.ReadToEnd();
    }

    // latest.yml: top-level "version:", "path:" and "sha512:" lines
    static string Field(string yml, string name)
    {
        foreach (string raw in yml.Split('\n'))
        {
            string line = raw.TrimEnd('\r');
            if (line.StartsWith(name + ":"))
                return line.Substring(name.Length + 1).Trim().Trim('\'', '"');
        }
        return null;
    }

    // Downloads the installer of the newest release to %TEMP% and checks it; returns its path.
    public static string Download(Progress progress)
    {
        try { ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072; } catch { } // TLS 1.2
        progress(0f, "Laczenie");
        string yml = GetText("https://github.com/" + Repo + "/releases/latest/download/latest.yml");
        string version = Field(yml, "version"), path = Field(yml, "path"), sha = Field(yml, "sha512");
        if (version == null || path == null || sha == null) throw new Exception("Zle dane wersji");
        if (path.IndexOfAny(new char[] { '/', '\\', ':' }) >= 0 || !path.EndsWith(".exe")) throw new Exception("Zla nazwa pliku");

        string dir = Path.Combine(Path.GetTempPath(), "CreatorClientSetup");
        Directory.CreateDirectory(dir);
        string file = Path.Combine(dir, path);
        string url = "https://github.com/" + Repo + "/releases/download/v" + version + "/" + Uri.EscapeDataString(path);

        byte[] hash;
        using (SHA512 h = SHA512.Create())
        using (WebResponse resp = Request(url).GetResponse())
        using (Stream src = resp.GetResponseStream())
        using (FileStream dst = new FileStream(file, FileMode.Create, FileAccess.Write))
        {
            long total = resp.ContentLength, done = 0;
            byte[] buf = new byte[81920];
            int n;
            while ((n = src.Read(buf, 0, buf.Length)) > 0)
            {
                dst.Write(buf, 0, n);
                h.TransformBlock(buf, 0, n, null, 0);
                done += n;
                float p = total > 0 ? (float)done / total : 0f;
                string mb = total > 0 ? string.Format("Pobieranie {0} / {1} MB", done >> 20, total >> 20) : "Pobieranie";
                progress(p, mb);
            }
            h.TransformFinalBlock(buf, 0, 0);
            hash = h.Hash;
        }
        progress(1f, "Sprawdzanie plikow");
        if (Convert.ToBase64String(hash) != sha)
        {
            try { File.Delete(file); } catch { }
            throw new Exception("Plik jest uszkodzony");
        }
        return file;
    }

    public static string DefaultFolder()
    {
        return Path.Combine(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs"), AppName);
    }

    // Runs the installer silently into the folder; returns its exit code.
    public static int Install(string file, string folder)
    {
        ProcessStartInfo si = new ProcessStartInfo(file, "/S /D=" + folder); // /D must be last and unquoted
        si.UseShellExecute = false;
        using (Process p = Process.Start(si))
        {
            p.WaitForExit();
            return p.ExitCode;
        }
    }

    // The installer normally makes the shortcut itself; this makes it if it did not.
    public static void EnsureDesktopShortcut(string exe)
    {
        try
        {
            string lnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), AppName + ".lnk");
            if (File.Exists(lnk) || !File.Exists(exe)) return;
            Type t = Type.GetTypeFromProgID("WScript.Shell");
            object shell = Activator.CreateInstance(t);
            object sc = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { lnk });
            Type st = sc.GetType();
            st.InvokeMember("TargetPath", BindingFlags.SetProperty, null, sc, new object[] { exe });
            st.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, sc, new object[] { Path.GetDirectoryName(exe) });
            st.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
        }
        catch { }
    }

    public static void RemoveDesktopShortcut()
    {
        try
        {
            string lnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), AppName + ".lnk");
            if (File.Exists(lnk)) File.Delete(lnk);
        }
        catch { }
    }
}

// ---------------------------------------------------------------------------------------------------------------
// Everything that is drawn. All sizes are in a 640x400 space that is scaled to the window.
static class Look
{
    public static readonly Color Paper = Color.FromArgb(239, 237, 230);
    public static readonly Color Ink = Color.FromArgb(27, 27, 27);
    public static readonly Color InkHover = Color.FromArgb(60, 60, 60);
    public static readonly Color Soft = Color.FromArgb(155, 151, 140);
    public static readonly Color Empty = Color.FromArgb(216, 212, 201);
    public static readonly Color Shadow = Color.FromArgb(36, 0, 0, 0);
    public const float W = 640, H = 400;

    static PrivateFontCollection fonts;
    static IntPtr fontMem = IntPtr.Zero;
    static FontFamily family;

    public static FontFamily Family
    {
        get
        {
            if (family != null) return family;
            // for checking the look on Linux (Mono draws private fonts badly): use the installed font
            if (Environment.GetEnvironmentVariable("CC_SYSTEM_FONT") == "1") { family = new FontFamily("Minecraft Five Bold"); return family; }
            fonts = new PrivateFontCollection();
            try
            {
                using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("font.ttf"))
                {
                    byte[] data = new byte[s.Length];
                    int got = 0;
                    while (got < data.Length) { int n = s.Read(data, got, data.Length - got); if (n <= 0) break; got += n; }
                    bool loaded = false;
                    try // from a file is the most reliable way
                    {
                        string dir = Path.Combine(Path.GetTempPath(), "CreatorClientSetup");
                        Directory.CreateDirectory(dir);
                        string ff = Path.Combine(dir, "font.ttf");
                        File.WriteAllBytes(ff, data);
                        fonts.AddFontFile(ff);
                        loaded = fonts.Families.Length > 0;
                    }
                    catch { }
                    if (!loaded)
                    {
                        fontMem = Marshal.AllocCoTaskMem(data.Length); // kept for the life of the app
                        Marshal.Copy(data, 0, fontMem, data.Length);
                        fonts.AddMemoryFont(fontMem, data.Length);
                    }
                }
                family = fonts.Families[0];
            }
            catch { family = FontFamily.GenericMonospace; }
            return family;
        }
    }

    static readonly System.Collections.Generic.Dictionary<float, Font> cache = new System.Collections.Generic.Dictionary<float, Font>();
    static Font F(float size)
    {
        Font f;
        if (!cache.TryGetValue(size, out f)) { f = new Font(Family, size, FontStyle.Regular, GraphicsUnit.Pixel); cache[size] = f; }
        return f;
    }

    static readonly StringFormat Fmt = MakeFmt();
    static StringFormat MakeFmt()
    {
        StringFormat f = (StringFormat)StringFormat.GenericTypographic.Clone();
        f.FormatFlags |= StringFormatFlags.NoWrap | StringFormatFlags.MeasureTrailingSpaces;
        return f;
    }

    public static SizeF Measure(Graphics g, string s, float size) { return g.MeasureString(s, F(size), PointF.Empty, Fmt); }

    static Color A(Color c, float a) { return Color.FromArgb(Math.Max(0, Math.Min(255, (int)(c.A * a))), c.R, c.G, c.B); }

    // Text centered on (x, y); shadow offset is ~12% of the size, as in the mockup
    public static RectangleF Text(Graphics g, string s, float x, float y, float size, Color color, float alpha, bool shadow)
    {
        if (alpha <= 0.01f) return RectangleF.Empty;
        SizeF sz = Measure(g, s, size);
        // the font's letters sit in the top part of its line box: center on the capital height
        // capitals are one em tall and end at the ascent (3333 of 2000 units): put their middle on y
        float px = x - sz.Width / 2f, py = y - size * 3333f / 2000f + size / 2f;
        if (shadow)
        {
            float o = Math.Max(2f, (float)Math.Round(size * 0.12f));
            using (SolidBrush b = new SolidBrush(A(Shadow, alpha))) g.DrawString(s, F(size), b, px + o, py + o, Fmt);
        }
        using (SolidBrush b = new SolidBrush(A(color, alpha))) g.DrawString(s, F(size), b, px, py, Fmt);
        return new RectangleF(px, y - size / 2f, sz.Width, size);
    }

    public static void Box(Graphics g, float x, float y, float w, float h, Color c, float alpha)
    {
        if (alpha <= 0.01f) return;
        using (SolidBrush b = new SolidBrush(A(c, alpha))) g.FillRectangle(b, x, y, w, h);
    }

    public static float Clamp(float v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    public static float Ease(float k) { k = Clamp(k); return 1 - (1 - k) * (1 - k) * (1 - k); }

    public static readonly RectangleF InstallBtn = new RectangleF(240, 212, 160, 44);
    public static readonly RectangleF RunBtn = new RectangleF(250, 312, 140, 40);
    public static readonly RectangleF RetryBtn = new RectangleF(200, 312, 240, 40);
    public static readonly RectangleF CloseBtn = new RectangleF(596, 10, 34, 32);
    public static RectangleF ShortcutHit = new RectangleF(200, 274, 240, 24);
    public static RectangleF ChangeHit = RectangleF.Empty;

    // The whole picture for one moment.
    //   start   0..1 how much of the start screen is shown
    //   inst    0..1 how much of the progress is shown; prog 0..1
    //   fin, fin2  0..1 the done text and button
    public static void Draw(Graphics g, State s)
    {
        g.SmoothingMode = SmoothingMode.None;
        g.TextRenderingHint = TextRenderingHint.AntiAlias;
        g.PixelOffsetMode = PixelOffsetMode.Half;
        g.Clear(Paper);

        Text(g, "CREATOR CLIENT", 320, 120, 30, Ink, 1, true);
        Text(g, "INSTALATOR", 320, 152, 10, Soft, 1, false);
        Text(g, "X", 612, 26, 12, s.Hover == "close" && s.CanClose ? Ink : Soft, s.CanClose ? 1f : 0.35f, false);

        if (s.Start > 0)
        {
            float a = s.Start;
            Box(g, InstallBtn.X, InstallBtn.Y, InstallBtn.Width, InstallBtn.Height, s.Hover == "install" ? InkHover : Ink, a);
            Text(g, "ZAINSTALUJ", 320, 234, 14, Color.White, a, false);
            string sc = (s.Shortcut ? "[x]" : "[ ]") + " Skrot na pulpicie";
            RectangleF r = Text(g, sc, 320, 286, 10, s.Hover == "shortcut" ? InkHover : Ink, a, false);
            if (!r.IsEmpty) ShortcutHit = RectangleF.Inflate(r, 10, 8);
            string folder = ShortPath(g, s.Folder, 9, 440);
            string change = "Zmien";
            float fw = Measure(g, folder, 9).Width, cw = Measure(g, change, 9).Width, gap = 14;
            float x0 = 320 - (fw + gap + cw) / 2;
            Text(g, folder, x0 + fw / 2, 370, 9, Soft, a * 0.9f, false);
            RectangleF cr = Text(g, change, x0 + fw + gap + cw / 2, 370, 9, s.Hover == "change" ? Ink : Soft, a, false);
            if (!cr.IsEmpty)
            {
                ChangeHit = RectangleF.Inflate(cr, 8, 8);
                if (s.Hover == "change") Box(g, cr.X, cr.Bottom + 3, cr.Width, 1, Ink, a);
            }
        }

        if (s.Squares > 0)
        {
            const int N = 20; const float sz = 14, gap = 6;
            float tw = N * sz + (N - 1) * gap, x0 = 320 - tw / 2, y0 = 228;
            float n = s.Prog * N;
            for (int i = 0; i < N; i++)
            {
                float x = x0 + i * (sz + gap);
                Box(g, x, y0, sz, sz, Empty, s.Squares);
                float k = Clamp(n - i);
                if (k > 0)
                {
                    float side = sz * (0.35f + 0.65f * Ease(k));
                    float o = (sz - side) / 2;
                    Box(g, x + o, y0 + o, side, side, Ink, s.Squares);
                }
            }
        }
        if (s.Inst > 0)
        {
            Text(g, ((int)Math.Round(s.Prog * 100)).ToString() + "%", 320, 282, 22, Ink, s.Inst, false);
            Text(g, s.Status ?? "", 320, 370, 10, Soft, s.Inst * s.StatusAlpha, false);
        }
        if (s.Fin > 0)
        {
            Text(g, "GOTOWE", 320, 282, 22, Ink, s.Fin, false);
            Box(g, RunBtn.X, RunBtn.Y, RunBtn.Width, RunBtn.Height, s.Hover == "run" ? InkHover : Ink, s.Fin2);
            Text(g, "URUCHOM", 320, 333, 13, Color.White, s.Fin2, false);
        }
        if (s.Err > 0)
        {
            Text(g, "COS POSZLO NIE TAK", 320, 236, 18, Ink, s.Err, false);
            Text(g, s.Error ?? "", 320, 274, 10, Soft, s.Err, false);
            Box(g, RetryBtn.X, RetryBtn.Y, RetryBtn.Width, RetryBtn.Height, s.Hover == "retry" ? InkHover : Ink, s.Err);
            Text(g, "SPROBUJ PONOWNIE", 320, 333, 12, Color.White, s.Err, false);
        }
    }

    // "C:\Users\Kuba\AppData\Local\Programs\Creator Launcher" -> "...\Programs\Creator Launcher" to fit
    static string ShortPath(Graphics g, string path, float size, float max)
    {
        if (Measure(g, path, size).Width <= max) return path;
        string[] parts = path.Split('\\');
        for (int i = 1; i < parts.Length; i++)
        {
            string t = "...\\" + string.Join("\\", parts, i, parts.Length - i);
            if (Measure(g, t, size).Width <= max) return t;
        }
        return "..." + path.Substring(Math.Max(0, path.Length - 30));
    }

    // For the --render check
    public static void Render(string state, float prog, string png)
    {
        State s = new State();
        s.Folder = "C:\\Users\\Kuba\\AppData\\Local\\Programs\\Creator Launcher";
        s.Shortcut = true; s.CanClose = true; s.StatusAlpha = 1;
        if (state == "start") s.Start = 1;
        else if (state == "install") { s.Squares = 1; s.Inst = 1; s.Prog = prog; s.Status = "Pobieranie 58 / 128 MB"; s.CanClose = false; }
        else if (state == "done") { s.Squares = 1; s.Prog = 1; s.Fin = 1; s.Fin2 = 1; }
        else if (state == "error") { s.Err = 1; s.Error = "Brak polaczenia z internetem"; }
        float k = 2f;
        using (Bitmap bmp = new Bitmap((int)(W * k), (int)(H * k)))
        using (Graphics g = Graphics.FromImage(bmp))
        {
            g.ScaleTransform(k, k);
            Draw(g, s);
            bmp.Save(png, System.Drawing.Imaging.ImageFormat.Png);
        }
    }
}

class State
{
    public float Start, Squares, Inst, Prog, Fin, Fin2, Err, StatusAlpha = 1;
    public string Status, Error, Folder, Hover;
    public bool Shortcut = true, CanClose = true;
}

// ---------------------------------------------------------------------------------------------------------------
class SetupForm : Form
{
    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr w, IntPtr l);

    enum Phase { Start, Working, Done, Error }
    Phase phase = Phase.Start;
    readonly State s = new State();
    readonly Stopwatch clock = Stopwatch.StartNew();
    readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
    float scale = 1.25f;
    double phaseAt, lastT, statusAt;
    float target;
    string pendingStatus, appExe;
    readonly object gate = new object();
    volatile bool workDone, workFailed;
    string failMessage;
    double installStartedAt = -1;

    public SetupForm()
    {
        Text = "Creator Client - instalator";
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.CenterScreen;
        DoubleBuffered = true;
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer, true);
        BackColor = Look.Paper;
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        using (Graphics g = CreateGraphics()) scale = 1.25f * g.DpiX / 96f;
        ClientSize = new Size((int)(Look.W * scale), (int)(Look.H * scale));
        s.Folder = Installer.DefaultFolder();
        s.Start = 1;
        timer.Interval = 15;
        timer.Tick += delegate { Step(); };
        timer.Start();
    }

    protected override CreateParams CreateParams
    {
        get { CreateParams cp = base.CreateParams; cp.ClassStyle |= 0x20000; /* CS_DROPSHADOW */ return cp; }
    }

    double Now { get { return clock.Elapsed.TotalSeconds; } }

    void Step()
    {
        double t = Now, dt = Math.Min(0.1, t - lastT); lastT = t;
        float since = (float)(t - phaseAt);
        switch (phase)
        {
            case Phase.Start:
                s.Start = Math.Min(1, s.Start + (float)dt * 4); break;
            case Phase.Working:
                s.Start = 1 - Look.Clamp(since / 0.3f);
                s.Squares = s.Inst = Look.Clamp((since - 0.15f) / 0.35f);
                float tg;
                lock (gate)
                {
                    tg = target;
                    if (installStartedAt >= 0) // the installer gives no progress: creep from 88% towards 99%
                        tg = 0.88f + 0.11f * (float)(1 - Math.Exp(-(t - installStartedAt) / 9.0));
                    if (pendingStatus != null && pendingStatus != s.Status)
                    {
                        bool sameKind = s.Status != null && pendingStatus.Split(' ')[0] == s.Status.Split(' ')[0];
                        if (sameKind) s.Status = pendingStatus; // only the numbers changed
                        else if (statusAt < 0) statusAt = t; // fade the old text out, then the new in
                    }
                }
                if (statusAt >= 0)
                {
                    float k = (float)(t - statusAt) / 0.18f;
                    if (k < 1) s.StatusAlpha = 1 - k;
                    else { lock (gate) s.Status = pendingStatus; statusAt = -1; s.StatusAlpha = 0; }
                }
                else s.StatusAlpha = Math.Min(1, s.StatusAlpha + (float)dt * 5.5f);
                s.Prog += (tg - s.Prog) * Math.Min(1f, (float)dt * 5f);
                if (workFailed) { Go(Phase.Error); s.Error = failMessage; }
                else if (workDone)
                {
                    s.Prog += (1 - s.Prog) * Math.Min(1f, (float)dt * 8f);
                    if (s.Prog > 0.995f) { s.Prog = 1; Go(Phase.Done); }
                }
                break;
            case Phase.Done:
                s.Inst = 1 - Look.Clamp(since / 0.35f);
                s.Fin = Look.Ease((since - 0.15f) / 0.6f);
                s.Fin2 = Look.Ease((since - 0.5f) / 0.6f);
                s.CanClose = true;
                break;
            case Phase.Error:
                s.Start = 0; s.Inst = s.Squares = 1 - Look.Clamp(since / 0.3f);
                s.Err = Look.Ease((since - 0.1f) / 0.5f);
                s.CanClose = true;
                break;
        }
        Invalidate();
    }

    void Go(Phase p) { phase = p; phaseAt = Now; }

    protected override void OnPaint(PaintEventArgs e)
    {
        e.Graphics.ScaleTransform(scale, scale);
        Look.Draw(e.Graphics, s);
        using (Pen p = new Pen(Look.Empty, 1f / scale)) e.Graphics.DrawRectangle(p, 0, 0, Look.W - 1f / scale, Look.H - 1f / scale);
    }

    string HitTest(Point pt)
    {
        PointF q = new PointF(pt.X / scale, pt.Y / scale);
        if (Look.CloseBtn.Contains(q)) return "close";
        if (phase == Phase.Start && s.Start > 0.9f)
        {
            if (Look.InstallBtn.Contains(q)) return "install";
            if (Look.ShortcutHit.Contains(q)) return "shortcut";
            if (Look.ChangeHit.Contains(q)) return "change";
        }
        if (phase == Phase.Done && s.Fin2 > 0.5f && Look.RunBtn.Contains(q)) return "run";
        if (phase == Phase.Error && s.Err > 0.5f && Look.RetryBtn.Contains(q)) return "retry";
        return null;
    }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        s.Hover = HitTest(e.Location);
        Cursor = s.Hover != null && (s.Hover != "close" || s.CanClose) ? Cursors.Hand : Cursors.Default;
    }

    protected override void OnMouseDown(MouseEventArgs e)
    {
        if (e.Button != MouseButtons.Left) return;
        if (HitTest(e.Location) == null) { ReleaseCapture(); SendMessage(Handle, 0xA1, (IntPtr)2, IntPtr.Zero); } // drag the window
    }

    protected override void OnMouseUp(MouseEventArgs e)
    {
        if (e.Button != MouseButtons.Left) return;
        switch (HitTest(e.Location))
        {
            case "close": if (s.CanClose) Close(); break;
            case "shortcut": s.Shortcut = !s.Shortcut; break;
            case "change": ChooseFolder(); break;
            case "install": case "retry": Begin(); break;
            case "run":
                try { if (appExe != null && File.Exists(appExe)) Process.Start(appExe); } catch { }
                Close(); break;
        }
    }

    void ChooseFolder()
    {
        using (FolderBrowserDialog d = new FolderBrowserDialog())
        {
            d.Description = "Gdzie zainstalowac Creator Launcher?";
            d.SelectedPath = Path.GetDirectoryName(s.Folder);
            if (d.ShowDialog(this) == DialogResult.OK && !string.IsNullOrEmpty(d.SelectedPath))
            {
                string p = d.SelectedPath.TrimEnd('\\');
                s.Folder = p.EndsWith("\\" + Installer.AppName) ? p : Path.Combine(p, Installer.AppName);
            }
        }
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (!s.CanClose && e.CloseReason == CloseReason.UserClosing) e.Cancel = true; // never stop half way
        base.OnFormClosing(e);
    }

    void Begin()
    {
        s.CanClose = false; s.Prog = 0; s.Err = 0; s.Fin = s.Fin2 = 0; s.Status = null; s.StatusAlpha = 0;
        target = 0; workDone = workFailed = false; installStartedAt = -1; statusAt = -1; pendingStatus = "Laczenie";
        Go(Phase.Working);
        string folder = s.Folder;
        bool shortcut = s.Shortcut;
        Thread th = new Thread(delegate ()
        {
            try
            {
                string file = Installer.Download(delegate (float p, string st)
                {
                    lock (gate) { target = 0.86f * p; pendingStatus = st; }
                });
                lock (gate) { target = 0.88f; pendingStatus = "Instalowanie"; installStartedAt = Now; }
                int code = Installer.Install(file, folder);
                if (code != 0) throw new Exception("Instalacja nie powiodla sie (kod " + code + ")");
                appExe = Path.Combine(folder, Installer.AppName + ".exe");
                if (shortcut) Installer.EnsureDesktopShortcut(appExe); else Installer.RemoveDesktopShortcut();
                try { File.Delete(file); } catch { }
                lock (gate) { installStartedAt = -1; target = 1; pendingStatus = "Gotowe"; }
                workDone = true;
            }
            catch (WebException)
            {
                failMessage = "Brak polaczenia z internetem";
                workFailed = true;
            }
            catch (Exception ex)
            {
                failMessage = Plain(ex.Message);
                workFailed = true;
            }
        });
        th.IsBackground = true;
        th.Start();
    }

    // the font has no Polish letters
    static string Plain(string m)
    {
        string from = "ąćęłńóśźżĄĆĘŁŃÓŚŹŻ", to = "acelnoszzACELNOSZZ";
        char[] c = m.ToCharArray();
        for (int i = 0; i < c.Length; i++) { int k = from.IndexOf(c[i]); if (k >= 0) c[i] = to[k]; }
        string r = new string(c);
        return r.Length > 60 ? r.Substring(0, 60) : r;
    }
}
