"""Java source of the JShell host used by the persistent Java kernel.

The host is compiled once (``javac``) into a cache directory and started per
notebook.  It speaks the same JSON-lines protocol as the Python worker (see
:mod:`app.execution.python_worker`) and evaluates cells with the
``jdk.jshell`` API, so variables, methods and classes live in one JVM session:
nothing is re-run when the next cell executes.

User code runs in a separate JVM managed by JShell; its ``System.out``/``err``
are forwarded to the host and ``System.in`` is fed from the notebook.
"""

HOST_CLASS = "CodebookJShellHost"

HOST_SOURCE = r'''
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.locks.ReentrantLock;
import java.util.regex.*;
import java.util.stream.Collectors;
import jdk.jshell.*;
import jdk.jshell.SourceCodeAnalysis.CompletionInfo;
import jdk.jshell.SourceCodeAnalysis.Completeness;
import jdk.jshell.SourceCodeAnalysis.Suggestion;

public class CodebookJShellHost {
    static final String[] DEFAULT_IMPORTS = {
        "import java.io.*;", "import java.math.*;", "import java.net.*;", "import java.nio.file.*;",
        "import java.time.*;", "import java.util.*;", "import java.util.concurrent.*;",
        "import java.util.function.*;", "import java.util.regex.*;", "import java.util.stream.*;"
    };
    static final Pattern STATIC_MAIN = Pattern.compile(
        "\\bstatic\\s+void\\s+main\\s*\\(\\s*(final\\s+)?String\\s*(\\[\\s*\\]\\s*\\w+|\\.\\.\\.\\s*\\w+|\\w+\\s*\\[\\s*\\])");

    static PrintStream proto;
    static final Object sendLock = new Object();
    static final LinkedBlockingQueue<Map<String, Object>> requests = new LinkedBlockingQueue<>();
    static final LinkedBlockingQueue<Map<String, Object>> stdinQueue = new LinkedBlockingQueue<>();
    static final ReentrantLock shellLock = new ReentrantLock();
    static volatile boolean busy = false;
    static volatile boolean waitingInput = false;
    static volatile boolean stopRequested = false;
    static volatile boolean shellDead = false;
    static volatile JShell shell;
    static final List<String> remoteOptions = new ArrayList<>();
    static final StreamOut out = new StreamOut("stdout");
    static final StreamOut err = new StreamOut("stderr");
    static final InputFeed input = new InputFeed();
    // snippet id -> line (1-based) in its cell, for stack traces
    static final Map<String, Integer> snippetLines = new ConcurrentHashMap<>();
    static final Map<String, String> snippetCells = new ConcurrentHashMap<>();

    public static void main(String[] args) throws Exception {
        proto = new PrintStream(new FileOutputStream(FileDescriptor.out), true, StandardCharsets.UTF_8);
        // Anything the host itself prints goes to stderr, never into the protocol.
        System.setOut(new PrintStream(new FileOutputStream(FileDescriptor.err), true, StandardCharsets.UTF_8));
        remoteOptions.addAll(Arrays.asList(args));
        shell = newShell();
        // Warm the compiler up while starting (startup has a long timeout), so the first real cell is fast.
        try {
            for (SnippetEvent event : shell.eval("int codebookWarmup__ = 1 + 1;")) shell.drop(event.snippet());
        } catch (Exception ignored) { }
        Thread control = new Thread(CodebookJShellHost::controlLoop, "codebook-control");
        control.setDaemon(true);
        control.start();
        Thread flusher = new Thread(() -> {
            while (true) {
                try { Thread.sleep(50); } catch (InterruptedException e) { return; }
                out.flushNow();
                err.flushNow();
            }
        }, "codebook-flush");
        flusher.setDaemon(true);
        flusher.start();
        send(obj("type", "ready", "version", 3));
        while (true) {
            Map<String, Object> req = requests.take();
            String action = str(req.get("action"));
            if ("shutdown".equals(action)) break;
            try {
                if ("ping".equals(action)) {
                    send(obj("type", "pong"));
                } else if ("reset".equals(action)) {
                    shellLock.lock();
                    try { closeShell(); shell = newShell(); } finally { shellLock.unlock(); }
                    send(obj("type", "reset_done"));
                } else if ("execute".equals(action)) {
                    execute(req);
                }
            } catch (Throwable t) {
                send(obj("type", "result", "status", "error", "exitCode", 1, "diagnostics", new ArrayList<>(),
                         "message", "Java kernel error: " + t));
            }
        }
        closeShell();
        System.exit(0);
    }

    // ---------------------------------------------------------------- shell
    static JShell newShell() {
        List<String> opts = new ArrayList<>(Arrays.asList("-Dfile.encoding=UTF-8", "-Dstdout.encoding=UTF-8", "-Dstderr.encoding=UTF-8"));
        opts.addAll(remoteOptions);
        JShell js = JShell.builder()
            .out(new PrintStream(out, true, StandardCharsets.UTF_8))
            .err(new PrintStream(err, true, StandardCharsets.UTF_8))
            .in(input)
            .remoteVMOptions(opts.toArray(new String[0]))
            .build();
        shellDead = false;
        js.onShutdown(s -> shellDead = true);
        for (String imp : DEFAULT_IMPORTS) js.eval(imp);
        // Remember the remote VM's forwarded System.in (used by the interactive terminal).
        js.eval("class __CbIO { static java.io.InputStream orig; static void init() { orig = System.in; } }");
        js.eval("__CbIO.init();");
        snippetLines.clear();
        snippetCells.clear();
        return js;
    }

    static void closeShell() {
        try { if (shell != null) shell.close(); } catch (Throwable ignored) { }
    }

    // -------------------------------------------------------------- control
    static void controlLoop() {
        try {
            BufferedReader reader = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
            String line;
            while ((line = reader.readLine()) != null) {
                line = line.trim();
                if (line.isEmpty()) continue;
                Object parsed;
                try { parsed = Json.parse(line); } catch (RuntimeException e) { continue; }
                if (!(parsed instanceof Map)) continue;
                @SuppressWarnings("unchecked") Map<String, Object> msg = (Map<String, Object>) parsed;
                String action = str(msg.get("action"));
                if ("stdin".equals(action) || "eof".equals(action)) {
                    stdinQueue.put(msg);
                } else if ("interrupt".equals(action)) {
                    if (busy) {
                        stopRequested = true;
                        if (waitingInput) stdinQueue.put(obj("action", "eof"));
                        try { shell.stop(); } catch (Throwable ignored) { }
                    }
                } else if ("complete".equals(action)) {
                    Thread t = new Thread(() -> complete(msg), "codebook-complete");
                    t.setDaemon(true);
                    t.start();
                } else if ("doc".equals(action)) {
                    Thread t = new Thread(() -> documentation(msg), "codebook-doc");
                    t.setDaemon(true);
                    t.start();
                } else {
                    requests.put(msg);
                }
            }
        } catch (Exception ignored) {
        }
        requests.add(obj("action", "shutdown"));
    }

    // ------------------------------------------------------------ execution
    static final class Outcome {
        String status = "success";
        int exitCode = 0;
        String message = null;
    }

    static void execute(Map<String, Object> req) {
        String cellId = str(req.get("cellId"));
        String code = str(req.get("code")).replace("\r\n", "\n");
        List<Object> diagnostics = new ArrayList<>();
        Outcome outcome = new Outcome();
        input.reset(str(req.get("stdin")), bool(req.get("interactive")));
        stopRequested = false;
        shellLock.lock();
        busy = true;
        try {
            prepareStdin(str(req.get("stdin")), bool(req.get("interactive")));
            evaluate(cellId, code, diagnostics, outcome);
        } catch (IllegalStateException e) {
            shellDead = true;
        } catch (Throwable t) {
            outcome.status = "error";
            outcome.exitCode = 1;
            outcome.message = "Java kernel error";
            errWrite("Java kernel error: " + t + "\n");
        } finally {
            busy = false;
            shellLock.unlock();
        }
        if (stopRequested && !"error".equals(outcome.status)) {
            outcome.status = "stopped";
            outcome.exitCode = 130;
            outcome.message = "Execution interrupted";
            errWrite("Execution interrupted.\n");
        }
        if (shellDead) {
            errWrite("The Java session ended (System.exit or a crash); notebook state was cleared.\n");
            shellLock.lock();
            try { closeShell(); shell = newShell(); } finally { shellLock.unlock(); }
        }
        out.flushNow();
        err.flushNow();
        send(obj("type", "result", "status", outcome.status, "exitCode", outcome.exitCode,
                 "diagnostics", diagnostics, "message", outcome.message));
    }

    /**
     * JShell forwards System.in from this host, but once that stream has reported
     * end of input the remote VM sees EOF forever, so a second cell that reads
     * input would fail.  Each non-interactive run therefore gets its own in-memory
     * System.in; interactive runs use the forwarded stream.
     */
    static void prepareStdin(String preset, boolean interactive) {
        String code = interactive
            ? "System.setIn(__CbIO.orig);"
            : "System.setIn(new java.io.ByteArrayInputStream(java.util.Base64.getDecoder().decode(\""
                + Base64.getEncoder().encodeToString(preset.getBytes(StandardCharsets.UTF_8)) + "\")));";
        try { shell.eval(code); } catch (IllegalStateException e) { throw e; } catch (Throwable ignored) { }
    }

    static void evaluate(String cellId, String code, List<Object> diags, Outcome outcome) {
        SourceCodeAnalysis sca = shell.sourceCodeAnalysis();
        String remaining = code;
        boolean onlyDeclarations = true;
        boolean sawDeclaration = false;
        String mainType = null;
        boolean topLevelMain = false;
        String lastValue = null;
        boolean showLast = false;
        int searchFrom = 0;
        while (true) {
            int lead = 0;
            while (lead < remaining.length() && Character.isWhitespace(remaining.charAt(lead))) lead++;
            if (lead >= remaining.length()) break;
            CompletionInfo info = sca.analyzeCompletion(remaining);
            Completeness completeness = info.completeness();
            if (completeness == Completeness.EMPTY) break;
            String src;
            String rest;
            if (completeness.isComplete()) {
                src = info.source();
                rest = info.remaining();
            } else {
                src = remaining.substring(lead);  // evaluate to obtain the compiler error
                rest = "";
            }
            if (src == null || src.isBlank()) break;
            // Where this snippet starts in the cell (for line numbers).
            String probe = src.strip();
            if (completeness == Completeness.COMPLETE_WITH_SEMI && probe.endsWith(";")) probe = probe.substring(0, probe.length() - 1).stripTrailing();
            String firstLine = probe.contains("\n") ? probe.substring(0, probe.indexOf('\n')) : probe;
            int found = firstLine.isEmpty() ? -1 : code.indexOf(firstLine, searchFrom);
            int start = found >= 0 ? found : Math.max(searchFrom, code.length() - remaining.length() + lead);
            searchFrom = start + Math.max(1, Math.min(probe.length(), code.length() - start));
            // `src` may begin with blank lines; positions JShell reports are relative to src itself.
            int leadInSrc = firstLine.isEmpty() ? 0 : Math.max(0, src.indexOf(firstLine));
            int srcBase = Math.max(0, start - leadInSrc);
            boolean endsWithSemi = completeness != Completeness.COMPLETE_WITH_SEMI && src.stripTrailing().endsWith(";");
            int startLine = lineOf(code, srcBase);
            List<SnippetEvent> events = shell.eval(src);
            if (shellDead) return;
            boolean failed = false;
            for (SnippetEvent ev : events) {
                if (ev.causeSnippet() != null) continue;
                Snippet sn = ev.snippet();
                snippetLines.put(sn.id(), startLine);
                snippetCells.put(sn.id(), cellId);
                if (ev.status() == Snippet.Status.REJECTED) {
                    failed = true;
                    boolean any = false;
                    for (Diag d : shell.diagnostics(sn).collect(Collectors.toList())) {
                        if (!d.isError()) continue;
                        any = true;
                        long pos = Math.max(0, Math.min(d.getStartPosition(), src.length()));
                        int line = lineOf(code, srcBase + (int) pos);
                        String text = d.getMessage(Locale.ENGLISH).replaceAll("(?m)^\\s*location: class\\s*$\\n?", "").stripTrailing();
                        diags.add(obj("cellId", cellId, "line", line, "message", text, "severity", "error"));
                        errWrite("Error (line " + line + "): " + text + "\n" + excerpt(src, (int) pos));
                    }
                    if (!any) {
                        diags.add(obj("cellId", cellId, "line", startLine, "message", "Code was rejected by the Java compiler", "severity", "error"));
                        errWrite("Error (line " + startLine + "): code was rejected by the Java compiler.\n");
                    }
                    continue;
                }
                if (ev.status() == Snippet.Status.RECOVERABLE_DEFINED || ev.status() == Snippet.Status.RECOVERABLE_NOT_DEFINED) {
                    if (sn instanceof DeclarationSnippet) {
                        List<String> missing = shell.unresolvedDependencies((DeclarationSnippet) sn).collect(Collectors.toList());
                        if (!missing.isEmpty()) {
                            errWrite("Note: " + describe(sn) + " can be used once " + String.join(", ", missing) + " is declared.\n");
                        }
                    }
                }
                JShellException ex = ev.exception();
                if (ex != null) {
                    failed = true;
                    reportException(ex, cellId, diags);
                    continue;
                }
                Snippet.Kind kind = sn.kind();
                if (kind == Snippet.Kind.IMPORT) {
                    continue;
                }
                if (kind == Snippet.Kind.TYPE_DECL) {
                    sawDeclaration = true;
                    if (STATIC_MAIN.matcher(sn.source()).find()) mainType = ((TypeDeclSnippet) sn).name();
                    lastValue = null;
                    showLast = false;
                    continue;
                }
                if (kind == Snippet.Kind.METHOD) {
                    sawDeclaration = true;
                    MethodSnippet m = (MethodSnippet) sn;
                    if ("main".equals(m.name()) && m.parameterTypes().replace(" ", "").matches("String(\\[\\]|\\.\\.\\.)")) topLevelMain = true;
                    lastValue = null;
                    showLast = false;
                    continue;
                }
                onlyDeclarations = false;
                if (kind == Snippet.Kind.EXPRESSION || sn.subKind() == Snippet.SubKind.TEMP_VAR_EXPRESSION_SUBKIND) {
                    lastValue = ev.value();
                    showLast = !endsWithSemi;
                } else {
                    lastValue = null;
                    showLast = false;
                }
            }
            if (stopRequested) return;
            if (failed) {
                outcome.status = "error";
                outcome.exitCode = 1;
                if (outcome.message == null) outcome.message = diags.isEmpty() ? "Runtime Error" : "Error";
                return;
            }
            remaining = rest;
            if (rest.isEmpty()) break;
        }
        if (showLast && lastValue != null) {
            out.writeText(lastValue + "\n");
        }
        // A pasted program (class with its own main, or a top-level main):
        // definitions alone would print nothing, so start it like `java` would.
        if (onlyDeclarations && sawDeclaration && (mainType != null || topLevelMain)) {
            String call = (mainType != null ? mainType + "." : "") + "main(new String[0]);";
            for (SnippetEvent ev : shell.eval(call)) {
                if (ev.causeSnippet() != null) continue;
                if (ev.exception() != null) {
                    reportException(ev.exception(), cellId, diags);
                    outcome.status = "error";
                    outcome.exitCode = 1;
                    outcome.message = "Runtime Error";
                } else if (ev.status() == Snippet.Status.REJECTED) {
                    outcome.status = "error";
                    outcome.exitCode = 1;
                    outcome.message = "Could not start main()";
                }
            }
        }
    }

    static void reportException(JShellException ex, String cellId, List<Object> diags) {
        if (ex instanceof EvalException) {
            EvalException ee = (EvalException) ex;
            StringBuilder sb = new StringBuilder("Exception in thread \"main\" ").append(ee.getExceptionClassName());
            if (ee.getMessage() != null) sb.append(": ").append(ee.getMessage());
            sb.append('\n');
            Integer firstLine = null;
            for (StackTraceElement el : ee.getStackTrace()) {
                String file = el.getFileName();
                if (file != null && file.startsWith("#")) {
                    String id = file.substring(1);
                    Integer base = snippetLines.get(id);
                    String owner = snippetCells.get(id);
                    String method = el.getMethodName() == null || el.getMethodName().isEmpty() || "do_it$".equals(el.getMethodName()) ? "<cell>" : el.getMethodName();
                    if (base != null) {
                        int line = base + Math.max(0, el.getLineNumber() - 1);
                        boolean here = cellId.equals(owner);
                        if (here && firstLine == null) firstLine = line;
                        sb.append("\tat ").append(method).append(here ? "(line " + line + ")" : "(earlier cell, line " + line + ")").append('\n');
                    } else {
                        sb.append("\tat ").append(method).append('\n');
                    }
                    continue;
                }
                String cls = el.getClassName();
                if (cls.startsWith("jdk.jshell") || cls.startsWith("jdk.internal") || cls.startsWith("REPL.")) continue;
                sb.append("\tat ").append(el).append('\n');
            }
            Throwable cause = ee.getCause();
            while (cause != null) {
                sb.append("Caused by: ").append(cause instanceof EvalException ? ((EvalException) cause).getExceptionClassName() + ": " + cause.getMessage() : cause.toString()).append('\n');
                cause = cause.getCause();
            }
            errWrite(sb.toString());
            String text = ee.getExceptionClassName() + (ee.getMessage() != null ? ": " + ee.getMessage() : "");
            diags.add(obj("cellId", cellId, "line", firstLine != null ? firstLine : 1, "message", text, "severity", "error"));
        } else if (ex instanceof UnresolvedReferenceException) {
            DeclarationSnippet sn = ((UnresolvedReferenceException) ex).getSnippet();
            List<String> missing = shell.unresolvedDependencies(sn).collect(Collectors.toList());
            String text = describe(sn) + " cannot be used until " + String.join(", ", missing) + " is declared";
            errWrite("Error: " + text + "\n");
            diags.add(obj("cellId", cellId, "line", 1, "message", text, "severity", "error"));
        } else {
            errWrite(String.valueOf(ex) + "\n");
            diags.add(obj("cellId", cellId, "line", 1, "message", String.valueOf(ex.getMessage()), "severity", "error"));
        }
    }

    static String describe(Snippet sn) {
        if (sn instanceof MethodSnippet) return "method " + ((MethodSnippet) sn).name() + "(" + ((MethodSnippet) sn).parameterTypes() + ")";
        if (sn instanceof TypeDeclSnippet) return "class " + ((TypeDeclSnippet) sn).name();
        if (sn instanceof VarSnippet) return "variable " + ((VarSnippet) sn).name();
        return "this code";
    }

    static String excerpt(String src, int pos) {
        int lineStart = src.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
        int lineEnd = src.indexOf('\n', pos);
        if (lineEnd < 0) lineEnd = src.length();
        String line = src.substring(lineStart, lineEnd);
        StringBuilder caret = new StringBuilder();
        for (int i = lineStart; i < pos && i - lineStart < line.length(); i++) caret.append(line.charAt(i - lineStart) == '\t' ? '\t' : ' ');
        return "    " + line + "\n    " + caret + "^\n";
    }

    static int lineOf(String code, int offset) {
        return 1 + countNewlines(code, offset);
    }

    static int countNewlines(String text, int end) {
        int n = 0;
        for (int i = 0; i < Math.min(end, text.length()); i++) if (text.charAt(i) == '\n') n++;
        return n;
    }

    // ----------------------------------------------------------- completion
    static void complete(Map<String, Object> msg) {
        String id = str(msg.get("id"));
        List<Object> items = new ArrayList<>();
        if (!busy && shellLock.tryLock()) {
            try {
                String code = str(msg.get("code")).replace("\r\n", "\n");
                int line = (int) num(msg.get("line"), 1);
                int column = (int) num(msg.get("column"), 1);
                int cursor = offsetOf(code, line, column);
                SourceCodeAnalysis sca = shell.sourceCodeAnalysis();
                String input = code.substring(0, cursor);
                for (int guard = 0; guard < 2000; guard++) {
                    CompletionInfo ci = sca.analyzeCompletion(input);
                    if (!ci.completeness().isComplete() || ci.remaining().isBlank()) break;
                    input = ci.remaining();
                }
                int[] anchor = new int[1];
                Set<String> seen = new HashSet<>();
                for (Suggestion s : sca.completionSuggestions(input, input.length(), anchor)) {
                    String cont = s.continuation();
                    boolean call = cont.endsWith("(") || cont.endsWith("()");
                    String label = cont.replaceAll("\\(\\)?$", "");
                    if (label.isEmpty() || !seen.add(label)) continue;
                    String kind = call ? "function" : (Character.isUpperCase(label.charAt(0)) ? "class" : "variable");
                    items.add(obj("label", label, "kind", kind));
                    if (items.size() >= 200) break;
                }
            } catch (Throwable ignored) {
            } finally {
                shellLock.unlock();
            }
        }
        send(obj("type", "completion", "id", id, "items", items, "source", "jshell"));
    }

    // -------------------------------------------------------- documentation
    /** Javadoc for what ends ``code`` (e.g. "Math.max(" or "String"), read from this JDK's own sources. */
    static void documentation(Map<String, Object> msg) {
        String id = str(msg.get("id"));
        List<Object> items = new ArrayList<>();
        boolean locked = false;
        try {
            locked = shellLock.tryLock(5, TimeUnit.SECONDS);
            if (locked && !busy) {
                String input = str(msg.get("code"));
                SourceCodeAnalysis sca = shell.sourceCodeAnalysis();
                for (SourceCodeAnalysis.Documentation doc : sca.documentation(input, input.length(), true)) {
                    String javadoc = doc.javadoc();
                    items.add(obj("signature", doc.signature(), "javadoc", javadoc == null ? "" : javadoc));
                    if (items.size() >= 24) break;
                }
            }
        } catch (Throwable ignored) {
        } finally {
            if (locked) shellLock.unlock();
        }
        send(obj("type", "completion", "id", id, "items", items, "source", "javadoc"));
    }

    static int offsetOf(String code, int line, int column) {
        int offset = 0;
        for (int l = 1; l < line && offset < code.length(); l++) {
            int nl = code.indexOf('\n', offset);
            if (nl < 0) return code.length();
            offset = nl + 1;
        }
        return Math.min(code.length(), offset + Math.max(0, column - 1));
    }

    // -------------------------------------------------------------- streams
    static void errWrite(String text) {
        err.writeText(text);
    }

    static final class StreamOut extends OutputStream {
        final String name;
        final ByteArrayOutputStream buf = new ByteArrayOutputStream();

        StreamOut(String name) { this.name = name; }

        @Override public synchronized void write(int b) {
            buf.write(b);
            if (buf.size() >= 8192) flushNow();
        }

        @Override public synchronized void write(byte[] b, int off, int len) {
            buf.write(b, off, len);
            if (buf.size() >= 8192) flushNow();
        }

        @Override public void flush() { }

        synchronized void writeText(String text) {
            byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
            buf.write(bytes, 0, bytes.length);
            flushNow();
        }

        synchronized void flushNow() {
            if (buf.size() == 0) return;
            byte[] data = buf.toByteArray();
            int cut = completeUtf8Length(data);
            buf.reset();
            if (cut < data.length) buf.write(data, cut, data.length - cut);
            if (cut > 0) {
                String text = new String(data, 0, cut, StandardCharsets.UTF_8).replace("\r\n", "\n");
                send(obj("type", "stream", "name", name, "text", text));
            }
        }
    }

    static int completeUtf8Length(byte[] d) {
        int n = d.length;
        int i = n - 1;
        int back = 0;
        while (i >= 0 && back < 3 && (d[i] & 0xC0) == 0x80) { i--; back++; }
        if (i < 0) return n;
        int lead = d[i] & 0xFF;
        int need = lead >= 0xF0 ? 4 : lead >= 0xE0 ? 3 : lead >= 0xC0 ? 2 : 1;
        return (n - i) < need ? i : n;
    }

    static final class InputFeed extends InputStream {
        private byte[] data = new byte[0];
        private int pos = 0;
        private boolean eof = false;
        private boolean interactive = false;

        synchronized void reset(String preset, boolean interactive) {
            this.data = preset.getBytes(StandardCharsets.UTF_8);
            this.pos = 0;
            this.eof = false;
            this.interactive = interactive;
        }

        @Override public int read() throws IOException {
            byte[] one = new byte[1];
            int n = read(one, 0, 1);
            return n <= 0 ? -1 : one[0] & 0xFF;
        }

        @Override public int read(byte[] b, int off, int len) throws IOException {
            if (len == 0) return 0;
            synchronized (this) {
                if (pos < data.length) {
                    int n = Math.min(len, data.length - pos);
                    System.arraycopy(data, pos, b, off, n);
                    pos += n;
                    return n;
                }
                if (!interactive || eof || !busy) return -1;
            }
            out.flushNow();
            err.flushNow();
            Map<String, Object> msg;
            waitingInput = true;
            try {
                send(obj("type", "input_request"));
                msg = stdinQueue.take();
            } catch (InterruptedException e) {
                return -1;
            } finally {
                waitingInput = false;
            }
            synchronized (this) {
                if ("stdin".equals(str(msg.get("action")))) {
                    data = (str(msg.get("text")) + "\n").getBytes(StandardCharsets.UTF_8);
                    int n = Math.min(len, data.length);
                    System.arraycopy(data, 0, b, off, n);
                    pos = n;
                    return n;
                }
                eof = true;
                return -1;
            }
        }

        @Override public int available() {
            synchronized (this) { return data.length - pos; }
        }
    }

    // ------------------------------------------------------------ transport
    static void send(Map<String, Object> message) {
        String json = Json.write(message);
        synchronized (sendLock) {
            proto.print(json);
            proto.print('\n');
            proto.flush();
        }
    }

    static Map<String, Object> obj(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i + 1 < kv.length; i += 2) m.put(String.valueOf(kv[i]), kv[i + 1]);
        return m;
    }

    static String str(Object o) { return o == null ? "" : String.valueOf(o); }

    static boolean bool(Object o) { return o instanceof Boolean ? (Boolean) o : "true".equals(String.valueOf(o)); }

    static double num(Object o, double fallback) { return o instanceof Number ? ((Number) o).doubleValue() : fallback; }

    /** Minimal JSON reader/writer (objects, arrays, strings, numbers, booleans, null). */
    static final class Json {
        final String s;
        int i = 0;

        Json(String s) { this.s = s; }

        static Object parse(String text) {
            Json j = new Json(text);
            Object v = j.value();
            j.ws();
            if (j.i != j.s.length()) throw new RuntimeException("trailing data");
            return v;
        }

        void ws() { while (i < s.length() && Character.isWhitespace(s.charAt(i))) i++; }

        Object value() {
            ws();
            if (i >= s.length()) throw new RuntimeException("eof");
            char c = s.charAt(i);
            if (c == '{') {
                i++;
                Map<String, Object> m = new LinkedHashMap<>();
                ws();
                if (s.charAt(i) == '}') { i++; return m; }
                while (true) {
                    ws();
                    String k = string();
                    ws();
                    if (s.charAt(i++) != ':') throw new RuntimeException("colon");
                    m.put(k, value());
                    ws();
                    char d = s.charAt(i++);
                    if (d == '}') return m;
                    if (d != ',') throw new RuntimeException("comma");
                }
            }
            if (c == '[') {
                i++;
                List<Object> l = new ArrayList<>();
                ws();
                if (s.charAt(i) == ']') { i++; return l; }
                while (true) {
                    l.add(value());
                    ws();
                    char d = s.charAt(i++);
                    if (d == ']') return l;
                    if (d != ',') throw new RuntimeException("comma");
                }
            }
            if (c == '"') return string();
            if (s.startsWith("true", i)) { i += 4; return Boolean.TRUE; }
            if (s.startsWith("false", i)) { i += 5; return Boolean.FALSE; }
            if (s.startsWith("null", i)) { i += 4; return null; }
            int start = i;
            while (i < s.length() && "+-0123456789.eE".indexOf(s.charAt(i)) >= 0) i++;
            return Double.parseDouble(s.substring(start, i));
        }

        String string() {
            if (s.charAt(i) != '"') throw new RuntimeException("string");
            i++;
            StringBuilder sb = new StringBuilder();
            while (true) {
                char c = s.charAt(i++);
                if (c == '"') return sb.toString();
                if (c != '\\') { sb.append(c); continue; }
                char e = s.charAt(i++);
                switch (e) {
                    case 'n': sb.append('\n'); break;
                    case 't': sb.append('\t'); break;
                    case 'r': sb.append('\r'); break;
                    case 'b': sb.append('\b'); break;
                    case 'f': sb.append('\f'); break;
                    case 'u': sb.append((char) Integer.parseInt(s.substring(i, i + 4), 16)); i += 4; break;
                    default: sb.append(e);
                }
            }
        }

        static String write(Object v) {
            StringBuilder sb = new StringBuilder();
            write(sb, v);
            return sb.toString();
        }

        @SuppressWarnings("unchecked")
        static void write(StringBuilder sb, Object v) {
            if (v == null) { sb.append("null"); return; }
            if (v instanceof Boolean) { sb.append(v); return; }
            if (v instanceof Number) {
                double d = ((Number) v).doubleValue();
                if (d == Math.rint(d) && Math.abs(d) < 1e15) sb.append((long) d); else sb.append(d);
                return;
            }
            if (v instanceof Map) {
                sb.append('{');
                boolean first = true;
                for (Map.Entry<String, Object> e : ((Map<String, Object>) v).entrySet()) {
                    if (!first) sb.append(',');
                    first = false;
                    quote(sb, e.getKey());
                    sb.append(':');
                    write(sb, e.getValue());
                }
                sb.append('}');
                return;
            }
            if (v instanceof Collection) {
                sb.append('[');
                boolean first = true;
                for (Object o : (Collection<Object>) v) {
                    if (!first) sb.append(',');
                    first = false;
                    write(sb, o);
                }
                sb.append(']');
                return;
            }
            quote(sb, String.valueOf(v));
        }

        static void quote(StringBuilder sb, String s) {
            sb.append('"');
            for (int k = 0; k < s.length(); k++) {
                char c = s.charAt(k);
                switch (c) {
                    case '"': sb.append("\\\""); break;
                    case '\\': sb.append("\\\\"); break;
                    case '\n': sb.append("\\n"); break;
                    case '\r': sb.append("\\r"); break;
                    case '\t': sb.append("\\t"); break;
                    default:
                        if (c < 0x20 || (c >= 0xD800 && c <= 0xDFFF)) sb.append(String.format("\\u%04x", (int) c));
                        else sb.append(c);
                }
            }
            sb.append('"');
        }
    }
}
'''
