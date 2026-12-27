// [cheesecake] every finger on the touchpad, for a page on this computer; reads only while a song or the setup asks
// [cheesecake] built by trackpad.mjs with the compiler that comes with Windows, so C# 5
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using Microsoft.Win32;

struct Contact
{
    public uint Id;
    // [cheesecake] share of the pad, 0 to 1, from its top left corner
    public double X, Y;
    // [cheesecake] Finger is false when the pad takes it for a palm
    public bool Down, Finger;
}

/// Puts the reports of one moment together; a pad may split its fingers over several.
class Frames
{
    int missing;
    List<Contact> contacts = new List<Contact>();
    HashSet<uint> known = new HashSet<uint>();

    public List<Contact> Add(int count, List<Contact> more)
    {
        // [cheesecake] only the first report of a moment has the count, the rest say 0
        if (count > 0) { missing = count; contacts = new List<Contact>(); }
        if (missing == 0) return null;
        var taken = Math.Min(more.Count, missing);
        contacts.AddRange(more.Take(taken));
        missing -= taken;
        if (missing > 0) return null;
        // [cheesecake] a finger that lands flat later on stays a finger
        var down = contacts.Where(c => c.Down && (c.Finger || known.Contains(c.Id))).ToList();
        known = new HashSet<uint>(down.Select(c => c.Id));
        return down;
    }
}

class Pad
{
    const ushort Desktop = 1, Digitizer = 0x0D;
    const int Good = 0x00110000;

    struct Slot { public ushort Link; public double Left, Right, Top, Bottom; }

    public IntPtr Device;
    public int Report;
    public double Width, Height;
    readonly List<Slot> slots = new List<Slot>();
    IntPtr parsed;

    public int Contacts { get { return slots.Count; } }

    public static List<Pad> All()
    {
        uint count = 0, size = (uint)(IntPtr.Size * 2);
        GetRawInputDeviceList(null, ref count, size);
        var list = new IntPtr[count * 2];
        var got = GetRawInputDeviceList(list, ref count, size);
        var pads = new List<Pad>();
        if (got == uint.MaxValue) return pads;
        for (var i = 0; i < got; i++)
        {
            // [cheesecake] type 2 is a HID device; the page and usage of a touchpad are 0x0D and 5
            if ((list[i * 2 + 1].ToInt64() & 0xFFFFFFFF) != 2) continue;
            var info = Marshal.AllocHGlobal(32);
            try
            {
                Marshal.WriteInt32(info, 32);
                uint room = 32;
                if (GetRawInputDeviceInfo(list[i * 2], 0x2000000B, info, ref room) == uint.MaxValue) continue;
                if (Marshal.ReadInt16(info, 20) != Digitizer || Marshal.ReadInt16(info, 22) != 5) continue;
            }
            finally { Marshal.FreeHGlobal(info); }
            var pad = new Pad { Device = list[i * 2] };
            if (pad.Open()) pads.Add(pad);
        }
        return pads;
    }

    bool Open()
    {
        uint size = 0;
        GetRawInputDeviceInfo(Device, 0x20000005, IntPtr.Zero, ref size);
        if (size == 0) return false;
        parsed = Marshal.AllocHGlobal((int)size);
        var got = GetRawInputDeviceInfo(Device, 0x20000005, parsed, ref size);
        if (got == 0 || got == uint.MaxValue) return false;
        var caps = new byte[64];
        if (HidP_GetCaps(parsed, caps) != Good) return false;
        Report = BitConverter.ToUInt16(caps, 4);
        var count = BitConverter.ToUInt16(caps, 48);
        const int Each = 72;
        var values = new byte[Each * count];
        if (count == 0 || HidP_GetValueCaps(0, values, ref count, parsed) != Good) return false;
        Func<int, int, int> at = (i, offset) => BitConverter.ToInt32(values, i * Each + offset);
        Func<int, int, ushort> small = (i, offset) => BitConverter.ToUInt16(values, i * Each + offset);
        Func<ushort, ushort, int> find = (link, usage) => Enumerable.Range(0, count)
            .Where(i => small(i, 6) == link && small(i, 0) == Desktop && small(i, 56) == usage)
            .DefaultIfEmpty(-1).First();
        for (var i = 0; i < count; i++)
        {
            if (small(i, 0) != Digitizer || small(i, 56) != 0x51) continue;
            var link = small(i, 6);
            int x = find(link, 0x30), y = find(link, 0x31);
            if (x < 0 || y < 0) continue;
            Width = Millimetres(at(x, 52) - at(x, 48), at(x, 32), at(x, 36));
            Height = Millimetres(at(y, 52) - at(y, 48), at(y, 32), at(y, 36));
            slots.Add(new Slot { Link = link, Left = at(x, 40), Right = at(x, 44), Top = at(y, 40), Bottom = at(y, 44) });
        }
        return slots.Count > 0;
    }

    static double Millimetres(int size, int exponent, int units)
    {
        // [cheesecake] the exponent is a signed half byte
        var power = exponent & 0xF;
        if (power > 7) power -= 16;
        var unit = (units & 0xF) == 1 ? 10.0 : (units & 0xF) == 3 ? 25.4 : 0;
        return size * unit * Math.Pow(10, power);
    }

    bool Value(ushort page, ushort link, ushort usage, byte[] report, out uint value)
    {
        return HidP_GetUsageValue(0, page, link, usage, out value, parsed, report, (uint)report.Length) == Good;
    }

    static double Share(uint value, double from, double to)
    {
        return Math.Min(1, Math.Max(0, (value - from) / Math.Max(1, to - from)));
    }

    public List<Contact> Read(byte[] report, out int count)
    {
        uint fingers, id, x, y;
        count = 0;
        if (!Value(Digitizer, 0, 0x54, report, out fingers)) return null;
        count = (int)fingers;
        var contacts = new List<Contact>();
        foreach (var slot in slots)
        {
            var usages = new ushort[16];
            uint length = 16;
            if (HidP_GetUsages(0, Digitizer, slot.Link, usages, ref length, parsed, report, (uint)report.Length) != Good) length = 0;
            if (!Value(Digitizer, slot.Link, 0x51, report, out id)
                || !Value(Desktop, slot.Link, 0x30, report, out x)
                || !Value(Desktop, slot.Link, 0x31, report, out y)) return null;
            var on = usages.Take((int)length).ToArray();
            contacts.Add(new Contact
            {
                Id = id, X = Share(x, slot.Left, slot.Right), Y = Share(y, slot.Top, slot.Bottom),
                Down = on.Contains((ushort)0x42), Finger = on.Contains((ushort)0x47),
            });
        }
        return contacts;
    }

    [DllImport("user32.dll")] static extern uint GetRawInputDeviceList([Out] IntPtr[] list, ref uint count, uint size);
    [DllImport("user32.dll", EntryPoint = "GetRawInputDeviceInfoW")] static extern uint GetRawInputDeviceInfo(IntPtr device, uint what, IntPtr data, ref uint size);
    [DllImport("hid.dll")] static extern int HidP_GetCaps(IntPtr parsed, [Out] byte[] caps);
    [DllImport("hid.dll")] static extern int HidP_GetValueCaps(int kind, [Out] byte[] caps, ref ushort count, IntPtr parsed);
    [DllImport("hid.dll")] static extern int HidP_GetUsageValue(int kind, ushort page, ushort link, ushort usage, out uint value, IntPtr parsed, byte[] report, uint length);
    [DllImport("hid.dll")] static extern int HidP_GetUsages(int kind, ushort page, ushort link, [Out] ushort[] usages, ref uint count, IntPtr parsed, byte[] report, uint length);
}

/// Windows' three and four finger gestures, off while it lives. It changes the user's own settings, so the
/// old ones are on disk first: a program that was killed gives them back at its next start.
class Gestures : IDisposable
{
    const string Key = @"Software\Microsoft\Windows\CurrentVersion\PrecisionTouchPad";
    static readonly string[] Names = { "ThreeFingerSlideEnabled", "ThreeFingerTapEnabled", "FourFingerSlideEnabled", "FourFingerTapEnabled" };
    static readonly string saved = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "gestures.txt");

    public Gestures()
    {
        GiveBack();
        using (var key = Registry.CurrentUser.OpenSubKey(Key, true))
        {
            if (key == null) return;
            var made = saved + ".new";
            File.WriteAllLines(made, Names.Select(name => name + "=" + key.GetValue(name)));
            File.Move(made, saved);
            foreach (var name in Names) key.SetValue(name, 0, RegistryValueKind.DWord);
        }
        Tell();
    }

    public void Dispose() { GiveBack(); }

    public static void GiveBack()
    {
        if (!File.Exists(saved)) return;
        using (var key = Registry.CurrentUser.OpenSubKey(Key, true))
        {
            if (key == null) return;
            foreach (var line in File.ReadAllLines(saved))
            {
                var parts = line.Split('=');
                int value;
                if (parts.Length != 2 || !Names.Contains(parts[0])) continue;
                // [cheesecake] an empty one was not set, which is Windows' own choice
                if (int.TryParse(parts[1], out value)) key.SetValue(parts[0], value, RegistryValueKind.DWord);
                else key.DeleteValue(parts[0], false);
            }
        }
        File.Delete(saved);
        Tell();
    }

    static void Tell() { SendNotifyMessage(new IntPtr(0xFFFF), 0x001A, IntPtr.Zero, "PrecisionTouchPad"); }

    [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SendNotifyMessageW")] static extern bool SendNotifyMessage(IntPtr window, uint kind, IntPtr word, string text);
}

/// Swallows the pointer, clicks and wheel that Windows makes from the fingers, while the game's window is in
/// front. A mouse works on: its moves come without a finger on the pad.
class Still : IDisposable
{
    delegate IntPtr Hook(int code, IntPtr kind, IntPtr more);
    // [cheesecake] a tap turns into a click only after the finger left
    const int AfterMs = 500;
    readonly Hook hook;
    readonly IntPtr handle, window;
    readonly Stopwatch since = Stopwatch.StartNew();
    bool touched, down;

    public Still(IntPtr window)
    {
        this.window = window;
        hook = Swallow;
        handle = SetWindowsHookEx(14, hook, GetModuleHandle(null), 0);
    }

    public void Touch(bool down)
    {
        this.down = down;
        touched = true;
        since.Restart();
    }

    IntPtr Swallow(int code, IntPtr kind, IntPtr more)
    {
        var ours = code >= 0 && touched && (down || since.ElapsedMilliseconds < AfterMs) && GetForegroundWindow() == window;
        return ours ? new IntPtr(1) : CallNextHookEx(IntPtr.Zero, code, kind, more);
    }

    public void Dispose() { if (handle != IntPtr.Zero) UnhookWindowsHookEx(handle); }

    [DllImport("user32.dll", EntryPoint = "SetWindowsHookExW")] static extern IntPtr SetWindowsHookEx(int kind, Hook hook, IntPtr module, uint thread);
    [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr handle);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr handle, int code, IntPtr kind, IntPtr more);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "GetModuleHandleW")] static extern IntPtr GetModuleHandle(string name);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
}

static class Program
{
    const uint Input = 0x00FF, Timer = 0x0113, Quit = 0x0012;
    static readonly object reading = new object(), turn = new object();
    static string token;
    static int open;
    static uint reader;
    static long left = Stopwatch.GetTimestamp();

    static int Main()
    {
        // [cheesecake] real pixels, as the page counts them
        SetProcessDpiAwarenessContext(new IntPtr(-4));
        var pads = Pad.All();
        if (pads.Count == 0) { Console.WriteLine("null"); return 0; }
        try { Gestures.GiveBack(); } catch (Exception) { }
        var secret = new byte[18];
        using (var random = RandomNumberGenerator.Create()) random.GetBytes(secret);
        token = BitConverter.ToString(secret).Replace("-", "").ToLowerInvariant();
        HttpListener server = null;
        var port = 0;
        var dice = new Random();
        for (var i = 0; server == null; i++)
        {
            port = dice.Next(49200, 65000);
            var made = new HttpListener();
            made.Prefixes.Add("http://127.0.0.1:" + port + "/");
            try { made.Start(); server = made; }
            catch (HttpListenerException) { if (i == 20) return 2; }
        }
        Console.WriteLine(string.Format(CultureInfo.InvariantCulture,
            "{{\"port\":{0},\"token\":\"{1}\",\"contacts\":{2},\"width\":{3:0.##},\"height\":{4:0.##}}}",
            port, token, pads[0].Contacts, pads[0].Width, pads[0].Height));
        Console.Out.Flush();
        new Thread(Leave) { IsBackground = true }.Start();
        for (; ; )
        {
            var context = server.GetContext();
            new Thread(() => Answer(context), 256 * 1024) { IsBackground = true }.Start();
        }
    }

    /// Ends the program soon after the last page let go of it.
    static void Leave()
    {
        for (; ; )
        {
            Thread.Sleep(5000);
            var idle = (Stopwatch.GetTimestamp() - Interlocked.Read(ref left)) / Stopwatch.Frequency;
            if (Volatile.Read(ref open) == 0 && idle >= 15) Environment.Exit(0);
        }
    }

    static void Answer(HttpListenerContext context)
    {
        var request = context.Request;
        var response = context.Response;
        Interlocked.Increment(ref open);
        try
        {
            response.Headers["Cache-Control"] = "no-store";
            response.Headers["Access-Control-Allow-Origin"] = "*";
            if (request.HttpMethod == "OPTIONS")
            {
                response.Headers["Access-Control-Allow-Private-Network"] = "true";
                response.StatusCode = 204;
                return;
            }
            if (request.QueryString["token"] != token) { response.StatusCode = 403; return; }
            response.ContentType = "text/plain";
            switch (request.Url.AbsolutePath)
            {
                case "/stay":
                    response.SendChunked = true;
                    for (; ; Thread.Sleep(3000)) Send(response, "");
                case "/touches":
                    response.SendChunked = true;
                    Touches(response, Number(request, "x"), Number(request, "y"),
                        request.QueryString["quiet"] == "1", request.QueryString["gestures"] == "off");
                    return;
                case "/settings":
                    Process.Start("ms-settings:devices-touchpad");
                    return;
                default:
                    response.StatusCode = 404;
                    return;
            }
        }
        // [cheesecake] a page that left breaks the next write
        catch (Exception) { }
        finally
        {
            try { response.Close(); } catch (Exception) { }
            Interlocked.Exchange(ref left, Stopwatch.GetTimestamp());
            Interlocked.Decrement(ref open);
        }
    }

    static double? Number(HttpListenerRequest request, string name)
    {
        double value;
        return double.TryParse(request.QueryString[name], NumberStyles.Float, CultureInfo.InvariantCulture, out value) ? value : (double?)null;
    }

    static void Send(HttpListenerResponse response, string line)
    {
        var bytes = Encoding.ASCII.GetBytes(line + "\n");
        response.OutputStream.Write(bytes, 0, bytes.Length);
        response.OutputStream.Flush();
    }

    /// Sends [[id,x,y],...] each time the fingers change, until the page leaves or another one asks.
    static void Touches(HttpListenerResponse response, double? x, double? y, bool quiet, bool noGestures)
    {
        lock (turn)
        {
            // [cheesecake] Windows sends the pad to one window per program, so the last reader goes first
            if (reader != 0) PostThreadMessage(reader, Quit, IntPtr.Zero, IntPtr.Zero);
            Monitor.Enter(reading);
            // [cheesecake] makes the message queue, so that a quit from the next one arrives
            Message none;
            PeekMessage(out none, IntPtr.Zero, 0, 0, 0);
            reader = GetCurrentThreadId();
        }
        var inbox = IntPtr.Zero;
        var held = false;
        Still still = null;
        Gestures gestures = null;
        Point before;
        GetCursorPos(out before);
        try
        {
            var pads = Pad.All();
            inbox = CreateWindowEx(0, "STATIC", null, 0, 0, 0, 0, 0, new IntPtr(-3), IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
            // [cheesecake] the page is in another program, so ask for all input and look who is in front
            if (pads.Count == 0 || inbox == IntPtr.Zero || !Register(inbox)) { response.StatusCode = 500; return; }
            SetTimer(inbox, new IntPtr(1), 400, IntPtr.Zero);
            var window = GetForegroundWindow();
            if (x != null && y != null)
            {
                var spot = new Point { X = (int)x, Y = (int)y };
                ClientToScreen(window, ref spot);
                SetCursorPos(spot.X, spot.Y);
                var cage = new Box { Left = spot.X, Top = spot.Y, Right = spot.X + 1, Bottom = spot.Y + 1 };
                held = true;
                ClipCursor(ref cage);
            }
            if (quiet) still = new Still(window);
            // [cheesecake] without them the song still plays
            if (noGestures) try { gestures = new Gestures(); } catch (Exception) { }
            Send(response, "");
            var frames = new Frames();
            var last = "[]";
            Message message;
            while (GetMessage(out message, IntPtr.Zero, 0, 0) > 0)
            {
                if (message.Kind == Timer) Send(response, "");
                else if (message.Kind == Input)
                {
                    IntPtr device;
                    foreach (var report in Reports(message.Long, out device))
                    {
                        var pad = pads.Find(p => p.Device == device && p.Report == report.Length);
                        if (pad == null) continue;
                        int count;
                        var contacts = pad.Read(report, out count);
                        // [cheesecake] a palm moves the pointer too
                        if (contacts != null && still != null) still.Touch(contacts.Any(c => c.Down));
                        var down = contacts == null ? null : frames.Add(count, contacts);
                        if (down == null) continue;
                        var line = GetForegroundWindow() != window ? "[]" : "[" + string.Join(",", down.Select(c =>
                            string.Format(CultureInfo.InvariantCulture, "[{0},{1:0.#####},{2:0.#####}]", c.Id, c.X, c.Y))) + "]";
                        if (line != last) Send(response, last = line);
                    }
                }
                DispatchMessage(ref message);
            }
        }
        finally
        {
            if (still != null) still.Dispose();
            if (gestures != null) try { gestures.Dispose(); } catch (Exception) { }
            if (held) { ClipCursor(IntPtr.Zero); SetCursorPos(before.X, before.Y); }
            Register(IntPtr.Zero);
            if (inbox != IntPtr.Zero) DestroyWindow(inbox);
            Monitor.Exit(reading);
        }
    }

    static List<byte[]> Reports(IntPtr input, out IntPtr device)
    {
        // [cheesecake] 24 bytes of header, then the size and number of reports, then the reports
        const uint Header = 24;
        var reports = new List<byte[]>();
        device = IntPtr.Zero;
        uint size = 0;
        GetRawInputData(input, 0x10000003, null, ref size, Header);
        if (size < 32) return reports;
        var data = new byte[size];
        var got = GetRawInputData(input, 0x10000003, data, ref size, Header);
        if (got == uint.MaxValue || got < 32 || BitConverter.ToInt32(data, 0) != 2) return reports;
        device = new IntPtr(BitConverter.ToInt64(data, 8));
        long each = BitConverter.ToUInt32(data, 24), count = BitConverter.ToUInt32(data, 28);
        if (each == 0 || 32 + each * count > got) return reports;
        for (var i = 0; i < count; i++)
        {
            var report = new byte[each];
            Buffer.BlockCopy(data, (int)(32 + i * each), report, 0, (int)each);
            reports.Add(report);
        }
        return reports;
    }

    static bool Register(IntPtr window)
    {
        var device = new RawDevice { Page = 0x0D, Usage = 5, Flags = window == IntPtr.Zero ? 1u : 0x100u, Window = window };
        return RegisterRawInputDevices(ref device, 1, (uint)Marshal.SizeOf(typeof(RawDevice)));
    }

    [StructLayout(LayoutKind.Sequential)] struct Point { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct Box { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] struct RawDevice { public ushort Page, Usage; public uint Flags; public IntPtr Window; }
    [StructLayout(LayoutKind.Sequential)] struct Message { public IntPtr Window; public uint Kind; public IntPtr Word, Long; public uint Time; public Point Spot; public uint More; }

    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] static extern bool RegisterRawInputDevices(ref RawDevice device, uint count, uint size);
    [DllImport("user32.dll")] static extern uint GetRawInputData(IntPtr input, uint what, [Out] byte[] data, ref uint size, uint header);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "CreateWindowExW")] static extern IntPtr CreateWindowEx(uint more, string kind, string title, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr module, IntPtr data);
    [DllImport("user32.dll")] static extern bool DestroyWindow(IntPtr window);
    [DllImport("user32.dll")] static extern IntPtr SetTimer(IntPtr window, IntPtr id, uint wait, IntPtr call);
    [DllImport("user32.dll", EntryPoint = "GetMessageW")] static extern int GetMessage(out Message message, IntPtr window, uint from, uint to);
    [DllImport("user32.dll", EntryPoint = "PeekMessageW")] static extern bool PeekMessage(out Message message, IntPtr window, uint from, uint to, uint remove);
    [DllImport("user32.dll", EntryPoint = "DispatchMessageW")] static extern IntPtr DispatchMessage(ref Message message);
    [DllImport("user32.dll", EntryPoint = "PostThreadMessageW")] static extern bool PostThreadMessage(uint thread, uint kind, IntPtr word, IntPtr more);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr window, ref Point spot);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Point spot);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern bool ClipCursor(ref Box box);
    [DllImport("user32.dll")] static extern bool ClipCursor(IntPtr none);
}
