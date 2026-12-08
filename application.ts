import { createProjectTaskRouter } from './server/domain/projects-tasks.ts';
import { createOrganizationRouter } from './server/domain/organization.ts';
import { createFileService, createFileRouter } from './server/files/index.ts';
import { createPortalRouter } from './server/portal/router.ts';
import { ChatService } from './server/chat/service.ts';
import { createChatRouter } from './server/chat/router.ts';
import { createNotificationService, createNotificationRouter } from './server/notifications/index.ts';
import { requestAudit } from './server/http/audit.ts';
import { requestFailure } from './server/http/errors.ts';
import { securityHeaders, clientApp } from './server/http/hosting.ts';
import { createAuth } from './server/auth/index.ts';
import { createWorkspaceRouter } from './server/workspaces/router.ts';
import { createSystemRouter } from './server/system/router.ts';
import { migrateIdentity } from './server/bootstrap/identity.ts';
import { ScopedState, membership, accessibleWorkspaces, manager } from './server/policy/scope.ts';
import { createPolicy } from './server/policy/index.ts';
import { attachRealtime } from './server/realtime.ts';
import { createCloudRealtime } from './server/cloud/realtime.ts';
import { cloudFailureLabel, retryCloudStartup } from './server/cloud/startup.ts';
import { VercelBlobStorage } from './server/cloud/blob-storage.ts';
import { createPublicRouter } from './server/public/router.ts';
import { createWordPressReceiver } from './server/integrations/wordpress.ts';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { createServer as createHttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { config, getJwtSecret, redactSensitive, validatePassword } from './server/local-config.ts';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DbService } from './src/data/dbService.ts';
import { PersistenceCoordinator } from './server/persistence.ts';
import { localAvatar } from './src/lib/localAssets.ts';
import { createInsightRouter } from './server/insights/service.ts';
import { IntegrationHub, createIntegrationRouter, createInboundHookRouter } from './server/integrations/hub.ts';
import { ProjectTaskService } from './server/domain/projects-tasks.ts';
import { SprintService, createSprintRouter } from './server/domain/sprints.ts';
import { EpicService, createEpicRouter } from './server/domain/epics.ts';
import { SearchService, createSearchRouter } from './server/search/service.ts';
import { projectBudgetAmount } from './server/domain/money.ts';
const app = express();
app.enable('case sensitive routing');
const backendPath = (path: string) => /^\/(?:api|socket\.io)(?:\/|$)/.test(path);
// API and WebSocket admission await the same database/schema initialization. On a
// serverless platform the client shell needs no storage, so a cold start paints the app while
// the database connects instead of holding the first page behind it.
app.use((req, res, next) => {
    if (config.serverless && !backendPath(req.path)) return next();
    void ready.then(() => next(), () => res.status(503).json({error:'CLOUD_INITIALIZATION_FAILED',message:'سرویس ذخیره‌سازی آماده نیست.'}));
});
app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);
app.use(securityHeaders({ production: process.env.NODE_ENV === 'production', appOrigin: config.appOrigin, secureOrigin: config.secureOrigin, cloud:config.serverless }));
if (config.serverless) {
    const client = express.Router();
    client.use(...clientApp(config.clientDir));
    app.use((req, res, next) => backendPath(req.path) ? next() : client(req, res, next));
}
const PORT = config.port;
const parseJson = express.json({ limit: '1mb', verify: (req: any, _res, buffer) => { req.rawBody = buffer.toString('utf8'); } });
app.use((req, res, next) => {
    const upload = req.method === 'POST' && req.get('X-File-Metadata') !== undefined &&
        /^\/api\/(?:files(?:\/[^/]+\/versions)?|public\/portal\/[^/]+\/files)\/?$/.test(req.path);
    if (upload) next(); else parseJson(req, res, next);
});
const httpServer = createHttpServer(app);
// Behind nginx or a cloud proxy, an idle keep-alive connection must outlive the
// proxy's (60s by default), or the server may close a socket that already carries
// the next request and the client sees ECONNRESET.
httpServer.keepAliveTimeout = 65_000;
httpServer.headersTimeout = 66_000;
const io = new SocketIOServer(httpServer, {
    transports: config.serverless ? ['websocket'] : ['polling', 'websocket'],
    allowRequest: (_req, callback) => { void ready.then(() => callback(null, true), () => callback('Storage unavailable', false)); },
    cors: {
        origin: config.appOrigin,
        methods: ["GET", "POST"]
    }
});
export async function initializeApplication() {
// Local SQLite or remote PostgreSQL share the same business-contract boundary.
const db = DbService.getInstance();
await retryCloudStartup('database', () => db.initializeCloud());
// All identity upgrades and private data boundaries use the same durable store.
await retryCloudStartup('identity', () => Promise.resolve(migrateIdentity(db)));
const RAW = db.getState();
const scoped = new ScopedState(RAW);
const STATE = scoped.state;
const persistence = new PersistenceCoordinator(db);
const cloudHub = db.cloudStore ? createCloudRealtime({query: (sql:string, values?:any[]) => db.cloudStore!.transactionQuery(sql, values)}) : undefined;
if (cloudHub) await retryCloudStartup('realtime', () => persistence.mutateResult(async () => { await cloudHub.initialize(); }));
let realtime: ReturnType<typeof attachRealtime>;
let chat: ChatService;
const auth = createAuth({ state: RAW, jwtSecret: config.cloud ? getJwtSecret : getJwtSecret(), appOrigin: config.appOrigin,
    afterCommit: operation => persistence.afterCommit(operation),
    onSessionsRevoked: ids => realtime?.revokeSessions(ids) });
const policy = createPolicy(scoped, auth.authenticateToken);
const authenticateToken = auth.authenticateToken;
const authorizeRoles = policy.authorizeRoles;
realtime = attachRealtime(io, auth, scoped, persistence, { markRead: (id, body) => chat.read(id, body), cloud:cloudHub, queueEvent:event=>db.queueCloudEvent(event) });
const broadcast = realtime.broadcast;
const broadcastRoom = realtime.broadcastRoom;
const files = createFileService({scoped, dataDir: config.dataDir, persistence, broadcast, broadcastWorkspace: realtime.broadcastWorkspace,
    cloudStorage:config.serverless ? new VercelBlobStorage({maxBytes:Number(process.env.FILE_MAX_BYTES || 25*1024*1024)}) : undefined});
if(config.serverless) await persistence.mutateResult(()=>files.collectCloudDeleted()).catch(()=>console.error('Cloud file cleanup deferred.'));
else files.collectDeleted();
let lastCloudCleanup=Date.now();
const notifications = createNotificationService({scoped,broadcast,broadcastWorkspace:realtime.broadcastWorkspace});
// Project and task changes reach the integrations hub; inbound hooks act through the same service.
let projectTasks: ProjectTaskService;
const integrationHub = new IntegrationHub({
    scoped, appOrigin: config.appOrigin,
    afterCommit: operation => persistence.afterCommit(operation),
    mutate: operation => persistence.mutate(operation),
    createTask: (_scope, body) => projectTasks.createTask(body),
    comment: (_scope, taskId, content) => projectTasks.comment(taskId, undefined, { content }),
    setStatus: (_scope, taskId, status, reason) => projectTasks.setStatus(taskId, { status, reason }),
});
const domainContext = { scoped, broadcast, notify: (input: any) => notifications.notify(input), integrations: (change: any) => integrationHub.emit(change) };
projectTasks = new ProjectTaskService(domainContext);
chat = new ChatService({scoped,files,broadcast,broadcastRoom,presence:realtime.presence,notify: input => notifications.notify(input),recordActivity: input => notifications.recordActivity(input)});
// Password hashing runs before the serialized storage queue (see prepareCredentials).
if(!config.cloud) app.use('/api/auth', auth.prepareCredentials);
// Static runtime facts need no storage transaction.
app.get('/api/runtime',(_req,res)=>res.json({cloud:config.cloud,directUpload:config.serverless,maxFileBytes:files.maxBytes}));
app.use(persistence.middleware);
if(config.cloud) {
    await db.cloudStore!.sharedQuery(`CREATE TABLE IF NOT EXISTS orbit_auth_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, until_at TIMESTAMPTZ NOT NULL)`);
    app.use('/api/auth', (req,res,next)=>{
        if(req.method!=='POST') return next();
        const group=req.path==='/login'?'login':req.path==='/register'?'register':req.path.startsWith('/check-')?'lookup':null;
        if(!group)return next();
        const limit=group==='login'?20:group==='register'?10:60;
        const key=createHash('sha256').update(group+':'+String(req.ip||'unknown')).digest('hex');
        void db.cloudStore!.sharedQuery(`INSERT INTO orbit_auth_limits(key,count,until_at) VALUES ($1,1,now()+interval '15 minutes') ON CONFLICT(key) DO UPDATE SET count=CASE WHEN orbit_auth_limits.until_at<=now() THEN 1 ELSE orbit_auth_limits.count+1 END, until_at=CASE WHEN orbit_auth_limits.until_at<=now() THEN now()+interval '15 minutes' ELSE orbit_auth_limits.until_at END RETURNING count`,[key]).then(result=>{
            if(Number(result.rows[0].count)>limit){res.setHeader('Retry-After','900');res.status(429).json({error:'RATE_LIMITED',message:'تعداد تلاش‌ها زیاد است؛ بعداً تلاش کنید.'});}else next();
        },next);
    });
    app.use('/api/auth',auth.prepareCredentials);
}
app.use(requestAudit(RAW));
app.use((req, _res, next) => {
    if (config.serverless && /^\/api\//.test(req.path) && (req.method==='DELETE'||Date.now()-lastCloudCleanup>60_000)) {
        lastCloudCleanup=Date.now();
        persistence.afterCommit(()=>persistence.mutateResult(()=>files.collectCloudDeleted()).then(()=>{}));
    } else if (!config.serverless && req.method === 'DELETE' && /^\/api\//.test(req.path)) persistence.afterCommit(() => files.collectDeleted());
    next();
});
app.use('/api/auth', auth.router);
app.use('/api/workspaces', createWorkspaceRouter({ state: RAW, authenticateToken }));
app.use('/api/public/hooks', createInboundHookRouter(integrationHub));
app.use('/api/public', createPublicRouter(RAW, scoped, {files, broadcastWorkspace: realtime.broadcastWorkspace}));
app.use('/api', createSystemRouter({ state: RAW, auth }));
app.use('/api/sites', createWordPressReceiver(RAW, scoped));
app.get('/api/health', authenticateToken, (_req, res) => res.json({ status: 'ok' }));
app.use(policy.middleware);
app.use('/api', createProjectTaskRouter(domainContext, projectTasks));
const sprintService = new SprintService(projectTasks);
app.use('/api', createSprintRouter(sprintService));
app.use('/api', createEpicRouter(new EpicService(projectTasks, sprintService)));
app.use('/api', createSearchRouter(new SearchService(projectTasks)));
app.use('/api', createIntegrationRouter(integrationHub));
app.use('/api', createOrganizationRouter({ scoped, broadcast, integrations: change => integrationHub.emit(change) }));
app.use('/api', createFileRouter(files));
app.use('/api', createPortalRouter({scoped, broadcast, files, broadcastWorkspace: realtime.broadcastWorkspace}));
app.use('/api', createChatRouter(chat));
app.use('/api', createNotificationRouter(notifications));
app.use('/api', createInsightRouter({ scoped, presence: realtime.presence }));
app.get('/api/users/lookup', (req: any, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase().replace(/^@/, '') : '';
    if (q.length < 2 || q.length > 254)
        return res.json([]);
    const localIds = scoped.memberIds(req.workspaceId);
    const found = RAW.users.filter(user => auth.isAccountActive(user) &&
        ((localIds.has(user.id) && [user.name, user.username].some(value => String(value || '').toLowerCase().includes(q))) ||
            (manager(req.workspaceMembership) && [user.username, user.email].some(value => String(value || '').toLowerCase() === q))));
    res.json(found.slice(0, 20).map(user => ({ id: user.id, name: user.name, username: user.username, avatar: user.avatar })));
});
// --- USER & TEAM MANAGEMENT ENDPOINTS ---
app.get('/api/users', (req, res) => {
    res.json(STATE.users.map(u => ({
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        role: membership(RAW, u, scoped.current()?.workspaceId || '')?.role || 'VIEWER',
        displayRole: u.role,
        status: realtime.presence(u.id,scoped.current()?.workspaceId || '') ? 'online' : 'offline',
        presenceStatus: realtime.presence(u.id,scoped.current()?.workspaceId || '') ? 'online' : 'offline',
        accountStatus: u.accountStatus || u.status || 'ACTIVE'
    })));
});
// --- DASHBOARD STATS ---
/** The calendar day of an instant in a time zone, as YYYY-MM-DD. */
const dayIn = (instant: Date, timeZone: string) => {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant); }
    catch { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant); }
};
app.get('/api/stats', (req, res) => {
    const tasks = STATE.tasks;
    const timeZone = typeof STATE.settings?.timezone === 'string' && STATE.settings.timezone ? STATE.settings.timezone : 'Asia/Tehran';
    const today = dayIn(new Date(), timeZone);
    const completedToday = tasks.filter(t => t.status === 'completed' && t.completedAt && Number.isFinite(Date.parse(t.completedAt)) && dayIn(new Date(t.completedAt), timeZone) === today).length;
    const onlineTeam = STATE.users.filter(u => realtime.presence(u.id, scoped.current()?.workspaceId || '')).length;
    let budgetTotal = 0;
    for (const project of STATE.projects) budgetTotal += projectBudgetAmount(project) ?? 0;
    res.json({
        totalProjects: STATE.projects.length,
        totalTasks: tasks.length,
        activeTasks: tasks.filter(t => !['completed', 'cancelled'].includes(t.status)).length,
        completedToday,
        onlineTeam,
        budgetTotal,
        budgetSum: `${budgetTotal.toLocaleString('fa-IR')} تومان`
    });
});
app.get('/api/logs', authenticateToken, authorizeRoles('ADMIN', 'OWNER'), (req, res) => {
    res.json(STATE.apiLogs.map((log: any) => ({ id: log.id, timestamp: log.timestamp, method: log.method, endpoint: String(log.endpoint || '').replace(/(\/api\/public\/portal\/)[^/]+/i, '$1[REDACTED]'), status: log.status })));
});
// --- WORDPRESS SITES ---
// A site is registered here; its real data arrives only from the signed connector
// (server/integrations/wordpress.ts). Nothing here invents versions, counts or health.
const WP_LOG_LIMIT = 200;
const logSite = (entry: any) => {
    STATE.wpLogs.unshift({ id: 'wp_log_' + randomUUID(), timestamp: new Date().toISOString(), ...entry });
    if (STATE.wpLogs.length > WP_LOG_LIMIT) STATE.wpLogs.splice(WP_LOG_LIMIT);
};
app.get('/api/sites/status', (req, res) => {
    res.json({
        sites: STATE.wpSites || [],
        logs: STATE.wpLogs || [],
        webhooks: STATE.wpWebhooks || []
    });
});
app.get('/api/sites/:projectId/key', (req: any, res) => {
    const site = STATE.wpSites.find((row: any) => row.projectId === req.params.projectId);
    if (!site)
        return res.status(404).json({ error: 'SITE_NOT_FOUND' });
    res.json({ apiKey: site.apiKey, projectId: site.projectId });
});
app.post('/api/sites/connect', (req, res) => {
    const { projectId, siteUrl, siteName } = req.body;
    if (!projectId || !siteUrl) {
        return res.status(400).json({ error: "REQUIRED_FIELDS", message: "انتخاب پروژه و آدرس سایت الزامی است" });
    }
    const existingIndex = STATE.wpSites.findIndex((s: any) => s.projectId === projectId);
    const existing = existingIndex >= 0 ? STATE.wpSites[existingIndex] : null;
    const site = {
        apiKey: existing?.apiKey?.length >= 32 ? existing.apiKey : randomBytes(32).toString('hex'),
        projectId,
        siteUrl,
        siteName: siteName || existing?.siteName || '',
        // Waiting for the connector's first signed report; until then no site facts are known.
        connectionStatus: existing?.lastSyncAt ? existing.connectionStatus || 'connected' : 'pending',
        ...(existing?.lastSyncAt ? { lastSyncAt: existing.lastSyncAt } : {}),
        createdAt: existing?.createdAt || new Date().toISOString()
    };
    if (existing) STATE.wpSites[existingIndex] = site;
    else STATE.wpSites.push(site);
    logSite({ projectId, event: 'site_registered', message: `سایت ${siteName || siteUrl} ثبت شد و منتظر اولین گزارش افزونه است.` });
    broadcast('wp_sites_updated', STATE.wpSites);
    broadcast('wp_logs_updated', STATE.wpLogs);
    res.status(201).json(site);
});
app.post('/api/sites/disconnect', (req, res) => {
    const { projectId } = req.body;
    if (!projectId)
        return res.status(400).json({ error: "PROJECT_ID_REQUIRED" });
    STATE.wpSites = STATE.wpSites.filter((s: any) => s.projectId !== projectId);
    logSite({ projectId, event: 'site_disconnected', message: 'اتصال سایت وردپرسی قطع گردید.' });
    broadcast('wp_sites_updated', STATE.wpSites);
    broadcast('wp_logs_updated', STATE.wpLogs);
    res.json({ success: true });
});
// Integration hub rows share this collection and carry webhook targets; they are served by /api/integrations only.
app.get('/api/external-connections', (req, res) => {
    res.json(STATE.externalApis.filter((row: any) => row?.kind !== 'integration'));
});
app.use(requestFailure);
let shuttingDown = false;
async function shutdown() {
    if (shuttingDown)
        return;
    shuttingDown = true;
    httpServer.close();
    await realtime.close();
    await persistence.stop();
    io.close();
    await db.close();
}
process.once('SIGINT', () => { shutdown().then(() => process.exit(0)).catch(error => { console.error(error); process.exit(1); }); });
process.once('SIGTERM', () => { shutdown().then(() => process.exit(0)).catch(error => { console.error(error); process.exit(1); }); });
// Vite / static file router orchestration
async function startServer() {
    app.use('/api', (_req, res) => res.status(404).json({ error: 'ENDPOINT_NOT_FOUND' }));
    // On a serverless platform the compiled client was mounted ahead of initialization
    // and the platform owns the listening socket.
    if (config.serverless) return;
    if (process.env.NODE_ENV !== "production") {
        console.log("Staging dev mode. Mounting Vite integration...");
        const { createServer: createViteServer } = await import('vite');
        const vite = await createViteServer({
            server: { middlewareMode: true, fs: {
                    allow: [config.rootDir],
                    deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/application.ts', '**/server.js',
                        '**/server/**', '**/scripts/**', '**/dist/server/**', '**/src/data/dbService.ts',
                        '**/db.json', '**/*.sqlite', '**/*.sqlite-*', '**/*.lock', '**/jwt-secret', config.dataDir.replace(/\\/g, '/') + '/**'],
                } },
            appType: "spa",
        });
        app.use(vite.middlewares);
    }
    else {
        console.log("Staging production mode. Hosting compiled bundle...");
        app.use(...clientApp(config.clientDir));
    }
    httpServer.listen(PORT, config.host, () => {
        console.log(`TS Orbit local server: ${config.appOrigin}`);
    });
}
await startServer();
return {app,httpServer,db,persistence,realtime};
}
export const ready = initializeApplication();
// A cloud instance that could not initialize would answer every API call with 503
// for as long as it lives. It ends once pending replies are sent, so the platform
// starts a fresh instance that initializes again.
ready.catch(error => { console.error('Application initialization failed:', cloudFailureLabel(error)); if (['SQLITE_DATA_NOT_MIGRATED', 'DATABASE_ENCODING_NOT_UTF8'].includes(error?.code)) console.error(error.message); if(!config.serverless)process.exitCode=1; else setTimeout(() => process.exit(1), 2_000); });
export default httpServer;

