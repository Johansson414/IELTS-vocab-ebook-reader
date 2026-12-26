#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

@interface AppDelegate : NSObject <NSApplicationDelegate, NSWindowDelegate>
@property (strong, nonatomic) NSWindow *window;
@property (strong, nonatomic) WKWebView *webView;
@property (strong, nonatomic) NSTask *serverTask;
@property (strong, nonatomic) NSPipe *stdoutPipe;
@property (assign, nonatomic) BOOL serverStarted;
@property (copy, nonatomic) NSString *stdoutBuffer;
@end

@implementation AppDelegate

- (NSDictionary *)locateServerConfig {
    NSFileManager *fm = [NSFileManager defaultManager];
    NSString *resDir = [[NSBundle mainBundle] resourcePath];
    NSString *bundleParent = [[[NSBundle mainBundle] bundlePath] stringByDeletingLastPathComponent];

    // 1. Self-contained standalone .app bundle layout
    NSString *embeddedScript = [resDir stringByAppendingPathComponent:@"scripts/server.py"];
    NSString *embeddedApp = [resDir stringByAppendingPathComponent:@"app"];
    if ([fm fileExistsAtPath:embeddedScript] && [fm fileExistsAtPath:embeddedApp]) {
        return @{
            @"script": embeddedScript,
            @"appDir": embeddedApp,
            @"extraZipDir": bundleParent
        };
    }

    // 2. Repository layout (dist/macos/*.app or beside repo root)
    NSString *siblingScript = [bundleParent stringByAppendingPathComponent:@"scripts/server.py"];
    NSString *siblingApp = [bundleParent stringByAppendingPathComponent:@"app"];
    if ([fm fileExistsAtPath:siblingScript] && [fm fileExistsAtPath:siblingApp]) {
        return @{
            @"script": siblingScript,
            @"appDir": siblingApp,
            @"extraZipDir": bundleParent
        };
    }
    return nil;
}

- (void)setupMenus {
    NSMenu *mainMenu = [[NSMenu alloc] init];

    NSMenuItem *appItem = [[NSMenuItem alloc] init];
    NSMenu *appMenu = [[NSMenu alloc] initWithTitle:@"雅思词汇电子书"];
    [appMenu addItemWithTitle:@"退出" action:@selector(terminate:) keyEquivalent:@"q"];
    [appItem setSubmenu:appMenu];
    [mainMenu addItem:appItem];

    NSMenuItem *editItem = [[NSMenuItem alloc] init];
    NSMenu *editMenu = [[NSMenu alloc] initWithTitle:@"编辑"];
    [editMenu addItemWithTitle:@"撤销" action:@selector(undo:) keyEquivalent:@"z"];
    [editMenu addItemWithTitle:@"重做" action:@selector(redo:) keyEquivalent:@"Z"];
    [editMenu addItem:[NSMenuItem separatorItem]];
    [editMenu addItemWithTitle:@"剪切" action:@selector(cut:) keyEquivalent:@"x"];
    [editMenu addItemWithTitle:@"拷贝" action:@selector(copy:) keyEquivalent:@"c"];
    [editMenu addItemWithTitle:@"粘贴" action:@selector(paste:) keyEquivalent:@"v"];
    [editMenu addItemWithTitle:@"全选" action:@selector(selectAll:) keyEquivalent:@"a"];
    [editItem setSubmenu:editMenu];
    [mainMenu addItem:editItem];

    NSMenuItem *viewItem = [[NSMenuItem alloc] init];
    NSMenu *viewMenu = [[NSMenu alloc] initWithTitle:@"显示"];
    NSMenuItem *reloadItem = [viewMenu addItemWithTitle:@"重新加载" action:@selector(reloadPage:) keyEquivalent:@"r"];
    [reloadItem setTarget:self];
    [viewMenu addItem:[NSMenuItem separatorItem]];
    NSMenuItem *closeItem = [viewMenu addItemWithTitle:@"关闭窗口" action:@selector(performClose:) keyEquivalent:@"w"];
    [closeItem setTarget:nil];
    [viewItem setSubmenu:viewMenu];
    [mainMenu addItem:viewItem];

    [NSApp setMainMenu:mainMenu];
}

- (void)reloadPage:(id)sender {
    if (self.webView) {
        [self.webView reload];
    }
}

- (void)showFatalAlert:(NSString *)title message:(NSString *)msg {
    NSAlert *alert = [[NSAlert alloc] init];
    alert.messageText = title;
    alert.informativeText = msg;
    alert.alertStyle = NSAlertStyleCritical;
    [alert addButtonWithTitle:@"好"];
    [alert runModal];
    [NSApp terminate:nil];
}

- (void)launchServerWithConfig:(NSDictionary *)cfg {
    NSString *scriptPath = cfg[@"script"];
    NSString *appDir = cfg[@"appDir"];
    NSString *extraZipDir = cfg[@"extraZipDir"];

    self.stdoutBuffer = @"";
    self.serverStarted = NO;

    NSTask *task = [[NSTask alloc] init];
    task.executableURL = [NSURL fileURLWithPath:@"/usr/bin/python3"];
    task.arguments = @[
        scriptPath,
        @"--app-dir", appDir,
        @"--extra-zip-dir", extraZipDir,
        @"--port", @"0",
        @"--bind", @"127.0.0.1",
        @"--print-port"
    ];
    task.currentDirectoryURL = [NSURL fileURLWithPath:[scriptPath stringByDeletingLastPathComponent]];

    NSPipe *pipe = [NSPipe pipe];
    task.standardOutput = pipe;
    task.standardError = [NSPipe pipe];
    self.stdoutPipe = pipe;
    self.serverTask = task;

    __weak typeof(self) weakSelf = self;
    pipe.fileHandleForReading.readabilityHandler = ^(NSFileHandle *handle) {
        NSData *data = [handle availableData];
        if (data.length == 0) return;
        NSString *chunk = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
        if (!chunk) return;
        dispatch_async(dispatch_get_main_queue(), ^{
            __strong typeof(weakSelf) self = weakSelf;
            if (!self || self.serverStarted) return;
            self.stdoutBuffer = [self.stdoutBuffer stringByAppendingString:chunk];
            NSRange rng = [self.stdoutBuffer rangeOfString:@"READY_PORT="];
            if (rng.location != NSNotFound) {
                NSString *rest = [self.stdoutBuffer substringFromIndex:NSMaxRange(rng)];
                NSRange endRng = [rest rangeOfCharacterFromSet:[NSCharacterSet newlineCharacterSet]];
                if (endRng.location != NSNotFound) {
                    NSString *portStr = [[rest substringToIndex:endRng.location] stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
                    NSInteger port = [portStr integerValue];
                    if (port > 0 && port < 65536) {
                        self.serverStarted = YES;
                        handle.readabilityHandler = nil;
                        NSString *urlStr = [NSString stringWithFormat:@"http://127.0.0.1:%ld/", (long)port];
                        [self.webView loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:urlStr]]];
                    }
                }
            }
        });
    };

    NSError *err = nil;
    if (![task launchAndReturnError:&err]) {
        [self showFatalAlert:@"无法启动内置服务" message:(err.localizedDescription ?: @"未知错误")];
    }

    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(8.0 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
        if (!self.serverStarted) {
            [self showFatalAlert:@"启动超时" message:@"内置电子书服务未在 8 秒内就绪，请检查系统 Python 3 是否可用。"];
        }
    });
}

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    [self setupMenus];

    NSRect frame = NSMakeRect(0, 0, 1280, 840);
    NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable |
                              NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable;
    self.window = [[NSWindow alloc] initWithContentRect:frame
                                              styleMask:style
                                                backing:NSBackingStoreBuffered
                                                  defer:NO];
    self.window.title = @"雅思词汇电子书阅读器";
    self.window.minSize = NSMakeSize(860, 600);
    self.window.delegate = self;
    [self.window center];

    WKWebViewConfiguration *cfg = [[WKWebViewConfiguration alloc] init];
    cfg.mediaTypesRequiringUserActionForPlayback = WKAudiovisualMediaTypeNone;

    self.webView = [[WKWebView alloc] initWithFrame:self.window.contentView.bounds configuration:cfg];
    self.webView.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    [self.window.contentView addSubview:self.webView];

    NSString *loadingHTML = @"<!DOCTYPE html><html><body style='margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#ede8dc;font-family:-apple-system,PingFang SC,sans-serif;color:#534c42;font-size:15px;'>正在打开电子书阅读器…</body></html>";
    [self.webView loadHTMLString:loadingHTML baseURL:nil];

    [self.window makeKeyAndOrderFront:nil];
    [NSApp activateIgnoringOtherApps:YES];

    NSDictionary *serverCfg = [self locateServerConfig];
    if (!serverCfg) {
        [self showFatalAlert:@"未找到电子书资源" message:@"请确认应用程序包完整，或重新运行构建脚本。"];
        return;
    }
    [self launchServerWithConfig:serverCfg];
}

- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender {
    return YES;
}

- (void)applicationWillTerminate:(NSNotification *)notification {
    if (self.stdoutPipe) {
        self.stdoutPipe.fileHandleForReading.readabilityHandler = nil;
    }
    if (self.serverTask && self.serverTask.isRunning) {
        [self.serverTask terminate];
    }
}

@end

int main(int argc, const char * argv[]) {
    @autoreleasepool {
        NSApplication *app = [NSApplication sharedApplication];
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        AppDelegate *delegate = [[AppDelegate alloc] init];
        app.delegate = delegate;
        [app run];
    }
    return 0;
}
