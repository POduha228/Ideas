// Per-user Windows setup. No elevation, networking or access to the project library.
using System;
using System.IO;
using System.IO.Compression;
using System.Windows.Forms;
using System.Diagnostics;
using System.Reflection;
using System.Globalization;
using System.Linq;
using System.Threading;
using Microsoft.Win32;

static class IdeasSetup {
    static readonly string root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","Ideas");
    static readonly string current = Path.Combine(root,"app");
    static readonly string exe = Path.Combine(current,"Ideas.exe");
    static readonly string self = Assembly.GetExecutingAssembly().Location;
    const string key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Ideas.InfiniteCanvas";
    const string manifest = "Ideas.files";
    const string title = "Ideas 0.9.0 Beta 2";
    static string T(string en,string ru) { return CultureInfo.CurrentUICulture.TwoLetterISOLanguageName=="ru"?ru:en; }
    static bool Confirm(string message) {
        return MessageBox.Show(message,title,MessageBoxButtons.YesNo,MessageBoxIcon.Question)==DialogResult.Yes;
    }
    static string Inside(string folder,string name) {
        string full=Path.GetFullPath(Path.Combine(folder,name));
        if(!full.StartsWith(folder+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase) || name.Contains(":")) throw new IOException("Invalid package path");
        for(string d=Path.GetDirectoryName(full); d!=null && d.Length>=folder.Length; d=Path.GetDirectoryName(d)) {
            if(Directory.Exists(d) && (File.GetAttributes(d)&FileAttributes.ReparsePoint)!=0) throw new IOException("Unexpected folder link");
        }
        return full;
    }
    static void Check(string dir) {
        if(!Directory.Exists(dir)) return;
        string file=Inside(dir,manifest);
        if(!File.Exists(file) || !File.ReadAllLines(file).Contains("Ideas.exe")) throw new IOException(T("The folder belongs to another installation.","Папка занята другой установкой.")+"\n"+dir);
        string program=Inside(dir,"Ideas.exe");
        if(File.Exists(program))using(File.Open(program,FileMode.Open,FileAccess.ReadWrite,FileShare.None)) {}
    }
    static void Remove(string dir) {
        if(!Directory.Exists(dir))return;
        Check(dir);
        string file=Inside(dir,manifest);
        var files=File.ReadAllLines(file).Select(n=>Inside(dir,n)).ToArray();
        foreach(string f in files) File.Delete(f);
        File.Delete(file);
        foreach(string f in files) {
            for(string d=Path.GetDirectoryName(f); d!=null && d.Length>dir.Length; d=Path.GetDirectoryName(d))
                if(Directory.Exists(d)&&!Directory.EnumerateFileSystemEntries(d).Any()) Directory.Delete(d);
        }
        if(!Directory.EnumerateFileSystemEntries(dir).Any()) Directory.Delete(dir);
    }
    static void Links(bool create) {
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        foreach(var folder in new[]{Environment.SpecialFolder.DesktopDirectory,Environment.SpecialFolder.Programs}) {
            string dir=Environment.GetFolderPath(folder);
            if(String.IsNullOrEmpty(dir))continue;
            foreach(string name in new[]{"Ideas.lnk","Ideas Beta.lnk"}) {
                string link=Path.Combine(dir,name);
                bool present=File.Exists(link);
                if(!present&&!create)continue;
                dynamic s=shell.CreateShortcut(link);
                if(present&&!String.Equals((string)s.TargetPath,exe,StringComparison.OrdinalIgnoreCase))continue;
                if(!create) {File.Delete(link);continue;}
                s.TargetPath=exe;s.WorkingDirectory=current;s.IconLocation=exe+",0";s.Description=title;s.Save();break;
            }
        }
    }
#if UNINSTALL
    static void Run(string[] args) {
        // Leave the installation directory before removing its files.
        if(args.Length==0) {
            if(!Confirm(T("Uninstall Ideas? Your boards and backups will be kept.","Удалить Ideas? Доски и резервные копии останутся на компьютере.")))return;
            string helper=Path.Combine(Path.GetTempPath(),"Ideas-remove-"+Guid.NewGuid().ToString("N")+".exe");
            File.Copy(self,helper);
            Process.Start(new ProcessStartInfo(helper,"--remove"){WorkingDirectory=Path.GetTempPath()});
            return;
        }
        if(args.Length!=1 || args[0]!="--remove" || !Path.GetFileName(self).StartsWith("Ideas-remove-"))return;
        Thread.Sleep(750);
        Check(current);
        Remove(current);
        Links(false);
        Registry.CurrentUser.DeleteSubKeyTree(key,false);
        if(Directory.Exists(root)&&!Directory.EnumerateFileSystemEntries(root).Any())Directory.Delete(root);
        MessageBox.Show(T("Ideas was removed. Your boards were kept.","Ideas удалена. Ваши доски сохранены."),title);
    }
#else
    static void Extract(string dest) {
        if(Directory.Exists(dest)) throw new IOException("Staging directory exists");
        Directory.CreateDirectory(dest);
        using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("Ideas.zip"))
        using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)) {
            foreach(var e in zip.Entries) {
                string f=Inside(dest,e.FullName);
                Directory.CreateDirectory(Path.GetDirectoryName(f));
                if(e.Name.Length>0)e.ExtractToFile(f);
            }
            File.WriteAllLines(Inside(dest,manifest),zip.Entries.Where(e=>e.Name.Length>0).Select(e=>e.FullName));
        }
        Check(dest);
        foreach(string name in new[]{"Ideas.exe","Uninstall.exe",@"resources\app\main.js",@"resources\app\renderer\index.html"})
            if(!File.Exists(Inside(dest,name)))throw new IOException("Missing "+name);
    }
    static void Register() {
        using(var k=Registry.CurrentUser.CreateSubKey(key)) {
            k.SetValue("DisplayName","Ideas");k.SetValue("DisplayVersion","0.9.0-beta.2");k.SetValue("Publisher","Ideas");
            k.SetValue("InstallLocation",current);k.SetValue("DisplayIcon",exe+",0");
            k.SetValue("UninstallString","\""+Path.Combine(current,"Uninstall.exe")+"\"");
            k.SetValue("NoModify",1);k.SetValue("NoRepair",1);
        }
        Links(true);
    }
    static void Run(string[] args) {
        if(args.Length==1&&args[0]=="--verify") {
            string test=Path.Combine(Path.GetTempPath(),"Ideas-setup-test-"+Guid.NewGuid().ToString("N"));
            Extract(test);
            File.WriteAllText(Path.Combine(test,"extra.txt"),"preserve");
            Remove(test);
            if(Directory.GetFileSystemEntries(test).Length!=1||!File.Exists(Path.Combine(test,"extra.txt")))throw new IOException("Cleanup failed");
            File.Delete(Path.Combine(test,"extra.txt"));Directory.Delete(test);
            return;
        }
        if(!Confirm(T("Install Ideas for your Windows account?\n\nDesktop and Start menu shortcuts will be created. Close Ideas before continuing.",
            "Установить Ideas для вашей учётной записи Windows?\n\nЯрлыки появятся на рабочем столе и в меню «Пуск». Перед продолжением закройте Ideas.")+"\n\n"+current))return;
        Directory.CreateDirectory(root);
        Check(current);
        string stage=Path.Combine(root,"stage-"+Guid.NewGuid().ToString("N"));
        string old=Path.Combine(root,"previous-"+Guid.NewGuid().ToString("N"));
        using(var form=new Form{Text=title,Width=420,Height=118,StartPosition=FormStartPosition.CenterScreen,ControlBox=false}) {
            form.Controls.Add(new Label{Left=22,Top=15,Width=360,Text=T("Installing Ideas…","Установка Ideas…")});
            form.Controls.Add(new ProgressBar{Left=22,Top=42,Width=360,Style=ProgressBarStyle.Marquee});
            form.Show(); Application.DoEvents();
            Extract(stage);
            if(Directory.Exists(current)) Directory.Move(current,old);
            try {
                Directory.Move(stage,current);
                Register();
            } catch {
                if(Directory.Exists(current))Directory.Move(current,stage);
                if(Directory.Exists(old))Directory.Move(old,current);
                else {Links(false);Registry.CurrentUser.DeleteSubKeyTree(key,false);}
                throw;
            }
            Remove(old);
        }
        if(Confirm(T("Ideas is installed. Open it now?","Ideas установлена. Запустить сейчас?")))Process.Start(exe);
    }
#endif
    [STAThread]
    static int Main(string[] args) {
        try {
            Application.EnableVisualStyles();
            using(var mutex=new Mutex(false,@"Local\IdeasSetup-0.9")) {
                if(!mutex.WaitOne(4000))return 2;
                try {Run(args);} finally {mutex.ReleaseMutex();}
            }
            return 0;
        } catch(Exception e) {
            if(args.Length>0&&args[0]=="--verify")Console.Error.WriteLine(e);
            else MessageBox.Show(T("Close Ideas and try again.","Закройте Ideas и повторите попытку.")+"\n\n"+e.Message,title,MessageBoxButtons.OK,MessageBoxIcon.Error);
            return 1;
        }
    }
}
