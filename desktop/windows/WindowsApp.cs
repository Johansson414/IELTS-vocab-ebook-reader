using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

namespace IELTSVocabReader
{
    internal sealed class ArchiveHandle : IDisposable
    {
        public string FileName;
        public ZipArchive Zip;
        public object SyncRoot = new object();

        public void Dispose()
        {
            if (Zip != null)
            {
                try { Zip.Dispose(); } catch { }
                Zip = null;
            }
        }
    }

    internal sealed class AudioEntryRef
    {
        public ArchiveHandle Archive;
        public string MemberName;
        public long Size;
    }

    internal sealed class AudioArchiveIndex : IDisposable
    {
        private readonly string _appDir;
        private readonly string _audioDir;
        private readonly List<ArchiveHandle> _handles = new List<ArchiveHandle>();
        private readonly Dictionary<string, AudioEntryRef> _entries = new Dictionary<string, AudioEntryRef>(StringComparer.OrdinalIgnoreCase);
        private readonly List<string> _archiveNames = new List<string>();

        public AudioArchiveIndex(string appDir)
        {
            _appDir = appDir;
            _audioDir = Path.Combine(appDir, "audio");
            Scan();
        }

        private List<string> CandidateZips()
        {
            List<string> found = new List<string>();
            HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            DirectoryInfo parentInfo = Directory.GetParent(_appDir);
            string[] dirs = parentInfo != null
                ? new string[] { _audioDir, parentInfo.FullName }
                : new string[] { _audioDir };

            foreach (string d in dirs)
            {
                if (!Directory.Exists(d)) continue;
                string[] zips = Directory.GetFiles(d, "*.zip");
                Array.Sort(zips, StringComparer.OrdinalIgnoreCase);
                foreach (string zp in zips)
                {
                    string full = Path.GetFullPath(zp);
                    if (seen.Add(full))
                    {
                        found.Add(full);
                    }
                }
            }
            return found;
        }

        private void Scan()
        {
            foreach (string zp in CandidateZips())
            {
                ZipArchive zf = null;
                try
                {
                    zf = ZipFile.OpenRead(zp);
                }
                catch
                {
                    continue;
                }

                ArchiveHandle handle = new ArchiveHandle();
                handle.FileName = Path.GetFileName(zp);
                handle.Zip = zf;

                int matched = 0;
                foreach (ZipArchiveEntry entry in zf.Entries)
                {
                    if (entry.Length <= 0 || string.IsNullOrEmpty(entry.Name)) continue;
                    string norm = entry.FullName.Replace('\\', '/');
                    if (norm.IndexOf("__MACOSX", StringComparison.OrdinalIgnoreCase) >= 0) continue;

                    string[] parts = norm.Split(new char[] { '/' }, StringSplitOptions.RemoveEmptyEntries);
                    if (parts.Length < 2) continue;

                    string parent = parts[parts.Length - 2].ToLowerInvariant();
                    string fname = parts[parts.Length - 1];
                    if ((parent == "uk" || parent == "us") && fname.EndsWith(".mp3", StringComparison.OrdinalIgnoreCase))
                    {
                        string slug = fname.Substring(0, fname.Length - 4).ToLowerInvariant();
                        string key = parent + "/" + slug;
                        if (!_entries.ContainsKey(key))
                        {
                            AudioEntryRef r = new AudioEntryRef();
                            r.Archive = handle;
                            r.MemberName = entry.FullName;
                            r.Size = entry.Length;
                            _entries[key] = r;
                            matched++;
                        }
                    }
                }

                if (matched > 0)
                {
                    _handles.Add(handle);
                    _archiveNames.Add(handle.FileName);
                }
                else
                {
                    handle.Dispose();
                }
            }
        }

        public byte[] ReadMp3(string accent, string slug)
        {
            string loose = Path.Combine(Path.Combine(_audioDir, accent), slug + ".mp3");
            if (File.Exists(loose))
            {
                FileInfo fi = new FileInfo(loose);
                if (fi.Length > 0)
                {
                    return File.ReadAllBytes(loose);
                }
            }

            string key = accent.ToLowerInvariant() + "/" + slug.ToLowerInvariant();
            AudioEntryRef r;
            if (!_entries.TryGetValue(key, out r))
            {
                return null;
            }

            lock (r.Archive.SyncRoot)
            {
                ZipArchiveEntry entry = r.Archive.Zip.GetEntry(r.MemberName);
                if (entry == null) return null;
                using (Stream s = entry.Open())
                using (MemoryStream ms = new MemoryStream())
                {
                    s.CopyTo(ms);
                    return ms.ToArray();
                }
            }
        }

        public string BuildStatusJson()
        {
            HashSet<string> uk = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            HashSet<string> us = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            foreach (string k in _entries.Keys)
            {
                if (k.StartsWith("uk/", StringComparison.OrdinalIgnoreCase)) uk.Add(k.Substring(3));
                else if (k.StartsWith("us/", StringComparison.OrdinalIgnoreCase)) us.Add(k.Substring(3));
            }

            string[] accents = new string[] { "uk", "us" };
            foreach (string a in accents)
            {
                string dir = Path.Combine(_audioDir, a);
                if (!Directory.Exists(dir)) continue;
                HashSet<string> target = (a == "uk") ? uk : us;
                foreach (string f in Directory.GetFiles(dir, "*.mp3"))
                {
                    FileInfo fi = new FileInfo(f);
                    if (fi.Length > 0) target.Add(Path.GetFileNameWithoutExtension(f));
                }
            }

            StringBuilder sb = new StringBuilder();
            sb.Append("{\"uk\":");
            sb.Append(uk.Count.ToString(CultureInfo.InvariantCulture));
            sb.Append(",\"us\":");
            sb.Append(us.Count.ToString(CultureInfo.InvariantCulture));
            sb.Append(",\"archives\":[");
            for (int i = 0; i < _archiveNames.Count; i++)
            {
                if (i > 0) sb.Append(",");
                sb.Append("\"");
                sb.Append(EscapeJson(_archiveNames[i]));
                sb.Append("\"");
            }
            sb.Append("],\"mode\":\"");
            sb.Append(_archiveNames.Count > 0 ? "zip-stream" : "files");
            sb.Append("\"}");
            return sb.ToString();
        }

        private static string EscapeJson(string s)
        {
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"");
        }

        public void Dispose()
        {
            foreach (ArchiveHandle h in _handles)
            {
                h.Dispose();
            }
            _handles.Clear();
            _entries.Clear();
        }
    }

    internal sealed class LocalHttpServer : IDisposable
    {
        private static readonly Regex AudioRouteRegex = new Regex("^/audio/(uk|us)/([a-z0-9_]+)\\.mp3$", RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private readonly string _rootDir;
        private readonly string _rootFullPrefix;
        private readonly AudioArchiveIndex _audioIndex;
        private TcpListener _listener;
        private volatile bool _running;
        private Thread _acceptThread;

        public int Port { get; private set; }

        public LocalHttpServer(string appDir, AudioArchiveIndex audioIndex)
        {
            _rootDir = Path.GetFullPath(appDir);
            _rootFullPrefix = _rootDir.EndsWith(Path.DirectorySeparatorChar.ToString())
                ? _rootDir
                : _rootDir + Path.DirectorySeparatorChar;
            _audioIndex = audioIndex;
        }

        public void Start()
        {
            _listener = new TcpListener(IPAddress.Loopback, 0);
            _listener.Start(64);
            Port = ((IPEndPoint)_listener.LocalEndpoint).Port;
            _running = true;

            _acceptThread = new Thread(AcceptLoop);
            _acceptThread.IsBackground = true;
            _acceptThread.Start();
        }

        private void AcceptLoop()
        {
            while (_running)
            {
                TcpClient client = null;
                try
                {
                    client = _listener.AcceptTcpClient();
                }
                catch
                {
                    if (!_running) break;
                    continue;
                }

                if (client != null)
                {
                    ThreadPool.QueueUserWorkItem(new WaitCallback(HandleClient), client);
                }
            }
        }

        private void HandleClient(object state)
        {
            TcpClient client = (TcpClient)state;
            try
            {
                client.ReceiveTimeout = 10000;
                client.SendTimeout = 15000;
                using (NetworkStream stream = client.GetStream())
                {
                    string reqLine;
                    Dictionary<string, string> headers;
                    if (!ReadRequest(stream, out reqLine, out headers))
                    {
                        return;
                    }

                    string[] parts = reqLine.Split(' ');
                    if (parts.Length < 2)
                    {
                        SendBytes(stream, Encoding.UTF8.GetBytes("Bad Request\n"), "text/plain; charset=utf-8", 400, "Bad Request", "no-cache", false, null);
                        return;
                    }

                    string method = parts[0].ToUpperInvariant();
                    if (method != "GET" && method != "HEAD")
                    {
                        SendBytes(stream, Encoding.UTF8.GetBytes("Method Not Allowed\n"), "text/plain; charset=utf-8", 405, "Method Not Allowed", "no-cache", false, null);
                        return;
                    }
                    bool headOnly = (method == "HEAD");

                    string rawTarget = parts[1];
                    int qIdx = rawTarget.IndexOf('?');
                    if (qIdx >= 0) rawTarget = rawTarget.Substring(0, qIdx);
                    string path = Uri.UnescapeDataString(rawTarget);

                    if (path == "/api/audio-status")
                    {
                        byte[] json = Encoding.UTF8.GetBytes(_audioIndex.BuildStatusJson());
                        SendBytes(stream, json, "application/json; charset=utf-8", 200, "OK", "no-cache", headOnly, null);
                        return;
                    }

                    Match m = AudioRouteRegex.Match(path);
                    if (m.Success)
                    {
                        string accent = m.Groups[1].Value.ToLowerInvariant();
                        string slug = m.Groups[2].Value.ToLowerInvariant();
                        string rangeHdr = null;
                        headers.TryGetValue("range", out rangeHdr);
                        HandleAudio(stream, accent, slug, rangeHdr, headOnly);
                        return;
                    }

                    HandleStatic(stream, path, headOnly);
                }
            }
            catch
            {
                // Ignore client disconnects
            }
            finally
            {
                try { client.Close(); } catch { }
            }
        }

        private static bool ReadRequest(NetworkStream stream, out string requestLine, out Dictionary<string, string> headers)
        {
            requestLine = null;
            headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

            List<byte> buf = new List<byte>(512);
            byte[] one = new byte[1];
            int matchState = 0;
            while (buf.Count < 16384)
            {
                int n = stream.Read(one, 0, 1);
                if (n <= 0) return false;
                byte b = one[0];
                buf.Add(b);

                if ((matchState == 0 || matchState == 2) && b == '\r') matchState++;
                else if (matchState == 1 && b == '\n') matchState = 2;
                else if (matchState == 3 && b == '\n') { matchState = 4; break; }
                else if (b == '\r') matchState = 1;
                else matchState = 0;
            }
            if (matchState != 4) return false;

            string raw = Encoding.ASCII.GetString(buf.ToArray());
            string[] lines = raw.Split(new string[] { "\r\n" }, StringSplitOptions.None);
            if (lines.Length == 0 || string.IsNullOrEmpty(lines[0])) return false;

            requestLine = lines[0];
            for (int i = 1; i < lines.Length; i++)
            {
                string ln = lines[i];
                if (string.IsNullOrEmpty(ln)) break;
                int colon = ln.IndexOf(':');
                if (colon > 0)
                {
                    string k = ln.Substring(0, colon).Trim();
                    string v = ln.Substring(colon + 1).Trim();
                    headers[k] = v;
                }
            }
            return true;
        }

        private void HandleAudio(NetworkStream stream, string accent, string slug, string rangeHeader, bool headOnly)
        {
            byte[] data = _audioIndex.ReadMp3(accent, slug);
            if (data == null)
            {
                SendBytes(stream, Encoding.UTF8.GetBytes("Audio not found\n"), "text/plain; charset=utf-8", 404, "Not Found", "no-cache", headOnly, null);
                return;
            }

            int total = data.Length;
            if (!string.IsNullOrEmpty(rangeHeader))
            {
                int start;
                int end;
                if (!TryParseRange(rangeHeader, total, out start, out end))
                {
                    string hdr = string.Format(
                        CultureInfo.InvariantCulture,
                        "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */{0}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                        total
                    );
                    byte[] hBytes = Encoding.ASCII.GetBytes(hdr);
                    stream.Write(hBytes, 0, hBytes.Length);
                    stream.Flush();
                    return;
                }

                int len = end - start + 1;
                byte[] chunk = new byte[len];
                Buffer.BlockCopy(data, start, chunk, 0, len);
                Dictionary<string, string> extra = new Dictionary<string, string>();
                extra["Accept-Ranges"] = "bytes";
                extra["Content-Range"] = string.Format(CultureInfo.InvariantCulture, "bytes {0}-{1}/{2}", start, end, total);
                SendBytes(stream, chunk, "audio/mpeg", 206, "Partial Content", "public, max-age=86400", headOnly, extra);
                return;
            }

            Dictionary<string, string> fullExtra = new Dictionary<string, string>();
            fullExtra["Accept-Ranges"] = "bytes";
            SendBytes(stream, data, "audio/mpeg", 200, "OK", "public, max-age=86400", headOnly, fullExtra);
        }

        private static bool TryParseRange(string headerVal, int totalLen, out int start, out int end)
        {
            start = 0;
            end = totalLen - 1;
            if (!headerVal.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase)) return false;

            string spec = headerVal.Substring(6).Split(',')[0].Trim();
            int dash = spec.IndexOf('-');
            if (dash < 0) return false;

            string startStr = spec.Substring(0, dash).Trim();
            string endStr = spec.Substring(dash + 1).Trim();

            if (startStr.Length == 0)
            {
                int suffix;
                if (!int.TryParse(endStr, NumberStyles.Integer, CultureInfo.InvariantCulture, out suffix) || suffix <= 0) return false;
                start = Math.Max(0, totalLen - suffix);
                end = totalLen - 1;
            }
            else if (endStr.Length == 0)
            {
                if (!int.TryParse(startStr, NumberStyles.Integer, CultureInfo.InvariantCulture, out start)) return false;
                end = totalLen - 1;
            }
            else
            {
                if (!int.TryParse(startStr, NumberStyles.Integer, CultureInfo.InvariantCulture, out start)) return false;
                if (!int.TryParse(endStr, NumberStyles.Integer, CultureInfo.InvariantCulture, out end)) return false;
            }

            if (start < 0 || start >= totalLen || end < start) return false;
            if (end >= totalLen) end = totalLen - 1;
            return true;
        }

        private void HandleStatic(NetworkStream stream, string rawPath, bool headOnly)
        {
            string rel = rawPath.Replace('/', Path.DirectorySeparatorChar).TrimStart(Path.DirectorySeparatorChar);
            if (string.IsNullOrEmpty(rel)) rel = "index.html";

            string fullPath = Path.GetFullPath(Path.Combine(_rootDir, rel));
            if (!fullPath.StartsWith(_rootFullPrefix, StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(fullPath, _rootDir, StringComparison.OrdinalIgnoreCase))
            {
                SendBytes(stream, Encoding.UTF8.GetBytes("Forbidden\n"), "text/plain; charset=utf-8", 403, "Forbidden", "no-cache", headOnly, null);
                return;
            }

            if (Directory.Exists(fullPath))
            {
                fullPath = Path.Combine(fullPath, "index.html");
            }
            if (!File.Exists(fullPath))
            {
                SendBytes(stream, Encoding.UTF8.GetBytes("Not found\n"), "text/plain; charset=utf-8", 404, "Not Found", "no-cache", headOnly, null);
                return;
            }

            byte[] body = File.ReadAllBytes(fullPath);
            string ctype = GetMimeType(Path.GetExtension(fullPath));
            SendBytes(stream, body, ctype, 200, "OK", "no-cache", headOnly, null);
        }

        private static string GetMimeType(string ext)
        {
            string e = (ext ?? "").ToLowerInvariant();
            if (e == ".html" || e == ".htm") return "text/html; charset=utf-8";
            if (e == ".css") return "text/css; charset=utf-8";
            if (e == ".js") return "application/javascript; charset=utf-8";
            if (e == ".json") return "application/json; charset=utf-8";
            if (e == ".mp3") return "audio/mpeg";
            if (e == ".png") return "image/png";
            if (e == ".svg") return "image/svg+xml";
            if (e == ".ico") return "image/x-icon";
            if (e == ".txt") return "text/plain; charset=utf-8";
            return "application/octet-stream";
        }

        private static void SendBytes(
            NetworkStream stream,
            byte[] body,
            string contentType,
            int statusCode,
            string statusText,
            string cacheControl,
            bool headOnly,
            Dictionary<string, string> extraHeaders)
        {
            StringBuilder sb = new StringBuilder();
            sb.AppendFormat(CultureInfo.InvariantCulture, "HTTP/1.1 {0} {1}\r\n", statusCode, statusText);
            sb.AppendFormat("Content-Type: {0}\r\n", contentType);
            sb.AppendFormat(CultureInfo.InvariantCulture, "Content-Length: {0}\r\n", body.Length);
            sb.AppendFormat("Cache-Control: {0}\r\n", cacheControl);
            if (extraHeaders != null)
            {
                foreach (KeyValuePair<string, string> kv in extraHeaders)
                {
                    sb.AppendFormat("{0}: {1}\r\n", kv.Key, kv.Value);
                }
            }
            sb.Append("Connection: close\r\n\r\n");

            byte[] headerBytes = Encoding.ASCII.GetBytes(sb.ToString());
            stream.Write(headerBytes, 0, headerBytes.Length);
            if (!headOnly && body.Length > 0)
            {
                stream.Write(body, 0, body.Length);
            }
            stream.Flush();
        }

        public void Dispose()
        {
            _running = false;
            if (_listener != null)
            {
                try { _listener.Stop(); } catch { }
                _listener = null;
            }
        }
    }

    internal static class Program
    {
        private static string LocateAppDir()
        {
            string exeDir = AppDomain.CurrentDomain.BaseDirectory;
            if (File.Exists(Path.Combine(exeDir, "index.html")))
            {
                return exeDir;
            }
            string nested = Path.Combine(exeDir, "app");
            if (File.Exists(Path.Combine(nested, "index.html")))
            {
                return nested;
            }
            return null;
        }

        private static string FindChromiumBrowser()
        {
            string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string pf64 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

            string[] candidates = new string[]
            {
                Path.Combine(pf86, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(pf64, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(localApp, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(pf64, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(pf86, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(localApp, @"Google\Chrome\Application\chrome.exe")
            };

            foreach (string c in candidates)
            {
                if (!string.IsNullOrEmpty(c) && File.Exists(c))
                {
                    return c;
                }
            }
            return null;
        }

        private static void RunTrayFallback(string url, string iconPath)
        {
            try
            {
                Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
            }
            catch { }

            NotifyIcon tray = new NotifyIcon();
            tray.Text = "雅思词汇电子书阅读器";
            if (File.Exists(iconPath))
            {
                try { tray.Icon = new Icon(iconPath); } catch { tray.Icon = SystemIcons.Application; }
            }
            else
            {
                tray.Icon = SystemIcons.Application;
            }

            ContextMenu menu = new ContextMenu();
            menu.MenuItems.Add("打开电子书", delegate(object s, EventArgs e)
            {
                try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { }
            });
            menu.MenuItems.Add("退出", delegate(object s, EventArgs e)
            {
                tray.Visible = false;
                Application.Exit();
            });
            tray.ContextMenu = menu;
            tray.DoubleClick += delegate(object s, EventArgs e)
            {
                try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { }
            };
            tray.Visible = true;
            tray.ShowBalloonTip(2500, "雅思词汇电子书", "电子书已在后台运行，双击托盘图标可重新打开。", ToolTipIcon.Info);

            Application.Run();
            tray.Dispose();
        }

        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            string appDir = LocateAppDir();
            if (appDir == null)
            {
                MessageBox.Show(
                    "未找到电子书资源目录（app\\index.html）。\n请保持 IELTSVocabReader.exe 与 app 文件夹在同一目录下。",
                    "雅思词汇电子书",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                return;
            }

            using (AudioArchiveIndex audioIndex = new AudioArchiveIndex(appDir))
            using (LocalHttpServer server = new LocalHttpServer(appDir, audioIndex))
            {
                try
                {
                    server.Start();
                }
                catch (Exception ex)
                {
                    MessageBox.Show(
                        "启动本地音频服务失败：\n" + ex.Message,
                        "雅思词汇电子书",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    return;
                }

                string url = string.Format(CultureInfo.InvariantCulture, "http://127.0.0.1:{0}/", server.Port);
                string iconPath = Path.Combine(appDir, "AppIcon.ico");
                string browserExe = FindChromiumBrowser();

                if (browserExe != null)
                {
                    string profileDir = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                        @"IELTSVocabReader\Profile"
                    );
                    try { Directory.CreateDirectory(profileDir); } catch { }

                    string args = string.Format(
                        "--app=\"{0}\" --window-size=1280,840 --user-data-dir=\"{1}\" --no-first-run --no-default-browser-check --disable-features=msEdgeSidebarV2",
                        url,
                        profileDir
                    );

                    ProcessStartInfo psi = new ProcessStartInfo();
                    psi.FileName = browserExe;
                    psi.Arguments = args;
                    psi.UseShellExecute = false;

                    DateTime startedAt = DateTime.UtcNow;
                    Process proc = null;
                    try
                    {
                        proc = Process.Start(psi);
                    }
                    catch
                    {
                        proc = null;
                    }

                    if (proc != null)
                    {
                        proc.WaitForExit();
                        double elapsedSec = (DateTime.UtcNow - startedAt).TotalSeconds;
                        // If Chromium immediately handed off to an existing process, keep server alive via tray icon
                        if (elapsedSec < 2.5)
                        {
                            RunTrayFallback(url, iconPath);
                        }
                        return;
                    }
                }

                RunTrayFallback(url, iconPath);
            }
        }
    }
}
