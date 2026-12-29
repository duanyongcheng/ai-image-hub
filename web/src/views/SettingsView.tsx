import { useEffect, useState } from "react";
import type {
  ChannelProbeResponse,
  McpPreferencesDto,
  PatTokenDto,
  UserChannelDto,
  WalletOverviewResponse,
  ChannelAuthMode,
  ChannelKind,
} from "@prismforge/shared";
import { api } from "../lib/api";
import { messageOf, useAction } from "../lib/hooks";
import { useWorkspace, date, fmt } from "../lib/workspace";
import { Icon } from "../lib/icons";
import { toast } from "../components/Toast";
import { Confirm, Modal } from "../components/Modal";
import {
  Code,
  Field,
  Heading,
  Loading,
  Segment,
  Table,
} from "../components/UI";

export function SettingsView({ tab }: { tab: string }) {
  if (tab === "mcp") return <Mcp />;
  if (tab === "wallet") return <Wallet />;
  return <Channels />;
}

function Channels() {
  const w = useWorkspace();
  const [channels, setChannels] = useState<UserChannelDto[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<UserChannelDto>();
  const [deleting, setDeleting] = useState<UserChannelDto>();
  const [probingId, setProbingId] = useState("");
  const { busy: saving, run: runSave } = useAction();
  const [form, setForm] = useState({
    name: "",
    kind: "google",
    baseUrl: "https://generativelanguage.googleapis.com",
    apiKey: "",
    families: ["gemini"] as ("gemini" | "openai")[],
    customModels: "",
    authMode: "api_key" as ChannelAuthMode,
    vertexProject: "",
    vertexLocation: "global",
    hasKey: false,
  });
  useEffect(() => {
    api<{ userChannels: UserChannelDto[] }>("/channels")
      .then((result) => setChannels(result.userChannels))
      .catch((error) => toast(messageOf(error), true));
  }, []);
  function chooseKind(kind: ChannelKind) {
    setForm((current) => ({
      ...current,
      kind,
      baseUrl:
        kind === "google"
          ? "https://generativelanguage.googleapis.com"
          : kind === "vertex"
            ? "https://aiplatform.googleapis.com"
          : kind === "openai"
            ? "https://api.openai.com"
            : "https://",
      families:
        kind === "google"
          ? ["gemini"]
          : kind === "vertex"
            ? ["gemini"]
          : kind === "openai"
            ? ["openai"]
            : ["gemini", "openai"],
    }));
  }
  async function save() {
    const result = await api<{ channel: UserChannelDto }>(
      editing ? "/channels/" + editing.id : "/channels",
      editing ? "PATCH" : "POST",
      {
        ...form,
        customModels: form.customModels
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean),
      },
    );
    setChannels((current) =>
      editing
        ? current.map((channel) =>
            channel.id === editing.id ? result.channel : channel,
          )
        : [...current, result.channel],
    );
    setOpen(false);
    setEditing(undefined);
    w.refreshCatalog();
    toast("渠道已保存");
  }
  async function remove() {
    if (!deleting) return;
    await api("/channels/" + deleting.id, "DELETE");
    setChannels((current) =>
      current.filter((channel) => channel.id !== deleting.id),
    );
    w.refreshCatalog();
    setDeleting(undefined);
    toast("渠道已删除");
  }
  return (
    <>
      <Heading title="渠道" hint="决定每次创作由谁付费、走哪条线路。" />
      <section className="block">
        <h3>系统渠道</h3>
        <Table headers={["渠道", "协议", "模型 · 每次积分", "状态"]}>
          {w.catalog.systemChannels.map((channel) => (
            <tr key={channel.id}>
              <td>
                <b>{channel.name}</b> <span className="badge">{channel.kindLabel}</span>
              </td>
              <td className="mono">{channel.protocol}</td>
              <td>
                {channel.models.map((model) => (
                  <span className="chip" key={model.id}>
                    {model.name} <b>{model.price}</b>
                  </span>
                ))}
              </td>
              <td>
                <span className="badge">
                  {channel.status === "online"
                    ? "正常 · " + channel.latencyMs + " ms"
                    : channel.status === "demo"
                      ? "演示沙箱 · 可直接体验"
                      : "已停用"}
                </span>
              </td>
            </tr>
          ))}
        </Table>
      </section>
      <section className="block">
        <div className="sec-head">
          <h3>我的渠道</h3>
          <button className="btn primary sm" onClick={() => { setEditing(undefined); setForm({ name: "", kind: "google", baseUrl: "https://generativelanguage.googleapis.com", apiKey: "", families: ["gemini"], customModels: "", authMode: "api_key", vertexProject: "", vertexLocation: "global", hasKey: false }); setOpen(true) }}>
            <Icon name="plus" size={15} />
            添加渠道
          </button>
        </div>
        <div className="list">
          {channels.map((channel) => (
            <div className="item" key={channel.id}>
              <div className="item-main">
                <b>{channel.name}</b>
                <span className="badge">{channel.kindLabel}</span>
                <small className="mono">
                  {channel.baseUrl} · {channel.maskedKey}
                </small>
              </div>
              <div className="row">
                <button
                  className="btn ghost sm"
                  disabled={probingId === channel.id}
                  onClick={() => {
                    if (probingId === channel.id) return;
                    setProbingId(channel.id);
                    api<ChannelProbeResponse>(
                      "/channels/" + channel.id + "/probe",
                      "POST",
                    )
                      .then((result) =>
                        toast(
                          result.ok
                            ? result.message + " · " + result.latencyMs + " ms"
                            : "连接失败：" + result.message,
                          !result.ok,
                        ),
                      )
                      .catch((error) => toast(messageOf(error), true))
                      .finally(() =>
                        setProbingId((current) =>
                          current === channel.id ? "" : current,
                        ),
                      );
                  }}
                >
                  {probingId === channel.id ? "测试中…" : "测试连接"}
                </button>
                <button
                  className="btn danger sm"
                  onClick={() => setDeleting(channel)}
                >
                  删除
                </button>
                <button className="btn ghost sm" onClick={() => { setEditing(channel); setForm({ name: channel.name, kind: channel.kind, baseUrl: channel.baseUrl, apiKey: "", families: channel.families, customModels: channel.customModels.join(","), authMode: channel.authMode, vertexProject: channel.vertexProject, vertexLocation: channel.vertexLocation, hasKey: channel.hasKey }); setOpen(true) }}>编辑</button>
              </div>
            </div>
          ))}
        </div>
      </section>
      {open && (
        <Modal
          title={editing ? "编辑个人渠道" : "添加个人渠道"}
          busy={saving}
          onClose={() => { setOpen(false); setEditing(undefined) }}
          footer={
            <>
              <button
                className="btn ghost"
                disabled={saving}
                onClick={() => { setOpen(false); setEditing(undefined) }}
              >
                取消
              </button>
              <button
                className="btn primary"
                disabled={saving}
                onClick={() => runSave(save)}
              >
                {saving ? "保存中…" : "保存渠道"}
              </button>
            </>
          }
        >
          <div className="form">
            <label className="field">
              <span>渠道类型</span>
              <select
                className="select"
                value={form.kind}
                onChange={(event) => chooseKind(event.target.value as ChannelKind)}
              >
                <option value="google">Google AI Studio</option>
                <option value="vertex">Google Vertex AI</option>
                <option value="openai">OpenAI 官方 Key</option>
                <option value="relay">New API / One API 中转站</option>
              </select>
            </label>
            <Field
              label="名称"
              value={form.name}
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
              required
            />
            <Field
              label="Base URL"
              className="mono"
              value={form.baseUrl}
              onChange={(event) =>
                setForm({ ...form, baseUrl: event.target.value })
              }
              required
            />
            {form.kind === "vertex" && <>
              <label className="field"><span>鉴权方式</span><select className="select" value={form.authMode} onChange={(event) => setForm({ ...form, authMode: event.target.value as ChannelAuthMode })}><option value="api_key">Vertex AI API Key</option><option value="service_account">GCP 服务账号 JSON</option></select></label>
              <Field label="Project ID" required={form.authMode === "service_account"} placeholder={form.authMode === "api_key" ? "选填；留空走 Vertex Express Mode" : "必填"} value={form.vertexProject} onChange={(event) => setForm({ ...form, vertexProject: event.target.value })} />
              <Field label="Location" value={form.vertexLocation} placeholder="推荐 global（Gemini 3 生图需 global），或如 us-central1" onChange={(event) => setForm({ ...form, vertexLocation: event.target.value })} />
            </>}
            {form.kind === "vertex" && form.authMode === "service_account" ? <label className="field"><span>服务账号 JSON</span><textarea className="textarea mono" placeholder={form.hasKey ? "已保存服务账号，留空保持不变" : "粘贴 GCP 服务账号 JSON"} value={form.apiKey} onChange={(event) => { const value = event.target.value; let project = form.vertexProject; try { const parsed = JSON.parse(value) as { project_id?: string }; if (!project && parsed.project_id) project = parsed.project_id } catch {} setForm({ ...form, apiKey: value, vertexProject: project }) }} /></label> : <Field label="API Key" type="password" placeholder={form.hasKey ? "已保存密钥，留空保持不变" : ""} value={form.apiKey} onChange={(event) => setForm({ ...form, apiKey: event.target.value })} required={!form.hasKey} />}
            <label className="field">
              <span>支持系列</span>
              <div className="row">
                {(["gemini", "openai"] as const).map((item) => (
                  <label className="switch" key={item}>
                    <input
                      type="checkbox"
                      checked={form.families.includes(item)}
                      disabled={form.kind !== "relay"}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          families: event.target.checked
                            ? [...form.families, item]
                            : form.families.filter((value) => value !== item),
                        })
                      }
                    />
                    <i />
                    {item === "gemini" ? "Gemini" : "GPT Image"}
                  </label>
                ))}
              </div>
            </label>
            <Field
              label="自定义模型别名（逗号分隔，可选）"
              value={form.customModels}
              onChange={(event) =>
                setForm({ ...form, customModels: event.target.value })
              }
            />
          </div>
        </Modal>
      )}
      {deleting && (
        <Confirm
          title="删除渠道"
          onClose={() => setDeleting(undefined)}
          onConfirm={remove}
          label="删除"
        >
          <p>删除“{deleting.name}”后，使用它的创作会回到系统渠道。</p>
        </Confirm>
      )}
    </>
  );
}

function Mcp() {
  const w = useWorkspace();
  const [tokens, setTokens] = useState<PatTokenDto[]>([]);
  const [preferences, setPreferences] = useState<McpPreferencesDto>({
    defaultModel: w.user.mcpDefaultModel,
    returnMode: w.user.mcpReturnMode,
  });
  const [snippetTab, setSnippetTab] = useState<"workbuddy" | "json">(
    "workbuddy",
  );
  const [newToken, setNewToken] = useState(false);
  const [tokenName, setTokenName] = useState("");
  const [expires, setExpires] = useState<number | null>(30);
  const [rawToken, setRawToken] = useState("");
  const [revoke, setRevoke] = useState<PatTokenDto>();
  const { busy: creatingToken, run: runCreateToken } = useAction();
  const [tool, setTool] = useState("edit_image");
  const [assetId, setAssetId] = useState(w.currentId);
  const [testPrompt, setTestPrompt] = useState("给画面加一点傍晚的暖光");
  const [channelTier, setChannelTier] = useState<"system" | "own">("system");
  const [testResult, setTestResult] = useState<{
    latencyMs: number;
    requestJson: Record<string, unknown>;
    responseJson: Record<string, unknown>;
    createdAsset?: { id: string };
    creditsRemaining: number;
  }>();
  useEffect(() => {
    api<{ tokens: PatTokenDto[]; preferences: McpPreferencesDto }>(
      "/mcp/tokens",
    )
      .then((result) => {
        setTokens(result.tokens);
        setPreferences(result.preferences);
      })
      .catch((error) => toast(messageOf(error), true));
  }, []);
  const snippet =
    snippetTab === "workbuddy"
      ? "名称：PrismForge\n连接地址：" +
        window.location.origin +
        "/mcp\n传输方式：Streamable HTTP\n认证：Bearer Token（粘贴下方创建的令牌）\n\n可用工具：generate_image · edit_image · get_asset · search_assets"
      : JSON.stringify(
          {
            mcpServers: {
              prismforge: {
                url: window.location.origin + "/mcp",
                headers: { Authorization: "Bearer img_pat_••••••••" },
              },
            },
          },
          null,
          2,
        );
  async function createToken() {
    const result = await api<{ token: PatTokenDto; rawToken: string }>(
      "/mcp/tokens",
      "POST",
      { name: tokenName.trim() || "未命名令牌", expiresInDays: expires },
    );
    setTokens((current) => [result.token, ...current]);
    setRawToken(result.rawToken);
    setNewToken(false);
    setTokenName("");
  }
  async function runTest() {
    try {
      const result = await api<typeof testResult>("/mcp/test-call", "POST", {
        tool,
        assetId,
        prompt: testPrompt,
        channelTier,
      });
      if (result) {
        setTestResult(result);
        w.updateCredits(result.creditsRemaining);
        w.refreshAssets();
      }
    } catch (error) {
      toast(messageOf(error), true);
    }
  }
  async function savePreferences(next: McpPreferencesDto) {
    setPreferences(next);
    try {
      await api("/mcp/preferences", "PUT", next);
      w.refreshUser();
    } catch (error) {
      toast(messageOf(error), true);
    }
  }
  return (
    <>
      <Heading
        title="WorkBuddy 连接"
        hint="让 WorkBuddy、Cursor 等 Agent 直接调用你的创作能力。"
      />
      <section className="block">
        <h3>连接方式</h3>
        <Segment
          label="连接方式"
          value={snippetTab}
          onChange={(value) => setSnippetTab(value as typeof snippetTab)}
          options={[
            ["workbuddy", "WorkBuddy"],
            ["json", ".mcp.json"],
          ]}
        />
        <Code value={snippet} />
      </section>
      <section className="block">
        <div className="sec-head">
          <h3>访问令牌</h3>
          <button className="btn primary sm" onClick={() => setNewToken(true)}>
            新建令牌
          </button>
        </div>
        <Table headers={["名称", "令牌", "创建", "有效期", "最近使用", "操作"]}>
          {tokens.map((token) => (
            <tr key={token.id}>
              <td>{token.name}</td>
              <td className="mono">{token.prefix}••••</td>
              <td>{date(token.createdAt)}</td>
              <td>{token.expiresAt ? date(token.expiresAt) : "永不过期"}</td>
              <td>{token.lastUsedAt ? date(token.lastUsedAt) : "从未使用"}</td>
              <td>
                <button
                  className="btn danger sm"
                  onClick={() => setRevoke(token)}
                >
                  吊销
                </button>
              </td>
            </tr>
          ))}
        </Table>
      </section>
      <section className="block">
        <h3>Agent 调用默认值</h3>
        <div className="form two">
          <label className="field">
            <span>默认模型</span>
            <select
              className="select"
              value={preferences.defaultModel}
              onChange={(event) =>
                savePreferences({
                  ...preferences,
                  defaultModel: event.target.value,
                })
              }
            >
              {w.catalog.models.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.name}
                </option>
              ))}
            </select>
          </label>
          <div className="field">
            <span>返回内容</span>
            <Segment
              label="返回内容"
              value={preferences.returnMode}
              onChange={(value) =>
                savePreferences({
                  ...preferences,
                  returnMode: value as "url" | "preview",
                })
              }
              options={[
                ["url", "URL + asset_id"],
                ["preview", "再附带小预览"],
              ]}
            />
          </div>
        </div>
      </section>
      <section className="block">
        <h3>调用测试台</h3>
        <div className="form">
          <div className="params">
            <label className="field">
              <span>工具</span>
              <select
                className="select"
                value={tool}
                onChange={(event) => setTool(event.target.value)}
              >
                <option value="edit_image">edit_image · 微调作品</option>
                <option value="generate_image">
                  generate_image · 新建作品
                </option>
                <option value="list_image_models">
                  list_image_models · 查询可用模型
                </option>
                <option value="search_assets">search_assets · 检索资产</option>
              </select>
            </label>
            <Field
              label="asset_id"
              className="mono"
              value={assetId}
              onChange={(event) => setAssetId(event.target.value)}
            />
          </div>
          <label className="field">
            <span>提示词</span>
            <textarea
              className="textarea"
              value={testPrompt}
              onChange={(event) => setTestPrompt(event.target.value)}
            />
          </label>
          <Segment
            label="渠道"
            value={channelTier}
            onChange={(value) => setChannelTier(value as typeof channelTier)}
            options={[
              ["system", "系统渠道"],
              ["own", "我的 Key"],
            ]}
          />
          <button className="btn primary" onClick={runTest}>
            <Icon name="plug" size={16} />
            运行
          </button>
        </div>
        {testResult && (
          <div className="two-col">
            <div>
              <span className="lbl">请求</span>
              <Code value={JSON.stringify(testResult.requestJson, null, 2)} />
            </div>
            <div>
              <span className="lbl">响应 · {testResult.latencyMs} ms</span>
              <Code value={JSON.stringify(testResult.responseJson, null, 2)} />
              {testResult.createdAsset && (
                <a
                  className="btn ghost sm"
                  href={"#/studio?asset=" + testResult.createdAsset.id}
                >
                  在工作台查看
                </a>
              )}
            </div>
          </div>
        )}
      </section>
      {newToken && (
        <Modal
          title="新建访问令牌"
          busy={creatingToken}
          onClose={() => setNewToken(false)}
          footer={
            <>
              <button
                className="btn ghost"
                disabled={creatingToken}
                onClick={() => setNewToken(false)}
              >
                取消
              </button>
              <button
                className="btn primary"
                disabled={creatingToken}
                onClick={() => runCreateToken(createToken)}
              >
                {creatingToken ? "创建中…" : "创建令牌"}
              </button>
            </>
          }
        >
          <Field
            label="名称"
            value={tokenName}
            onChange={(event) => setTokenName(event.target.value)}
            required
          />
          <label className="field">
            <span>有效期</span>
            <select
              className="select"
              value={expires === null ? "never" : String(expires)}
              onChange={(event) =>
                setExpires(
                  event.target.value === "never"
                    ? null
                    : Number(event.target.value),
                )
              }
            >
              <option value="30">30 天</option>
              <option value="90">90 天</option>
              <option value="never">永不过期</option>
            </select>
          </label>
        </Modal>
      )}
      {rawToken && (
        <Modal
          title="复制你的令牌"
          onClose={() => setRawToken("")}
          footer={
            <button className="btn primary" onClick={() => setRawToken("")}>
              我已保存
            </button>
          }
        >
          <Code value={rawToken} />
          <p className="hint">这是它唯一一次完整显示，关闭后无法再查看。</p>
        </Modal>
      )}
      {revoke && (
        <Confirm
          title="吊销令牌"
          onClose={() => setRevoke(undefined)}
          onConfirm={async () => {
            await api("/mcp/tokens/" + revoke.id, "DELETE");
            setTokens((current) =>
              current.filter((token) => token.id !== revoke.id),
            );
            setRevoke(undefined);
          }}
          label="吊销"
        >
          <p>吊销“{revoke.name}”后，Agent 会立即失去访问权限。</p>
        </Confirm>
      )}
    </>
  );
}

function Wallet() {
  const w = useWorkspace();
  const [data, setData] = useState<WalletOverviewResponse>();
  const [section, setSection] = useState<"ledger" | "calls" | "security">(
    "ledger",
  );
  useEffect(() => {
    api<WalletOverviewResponse>("/wallet")
      .then(setData)
      .catch((error) => toast(messageOf(error), true));
  }, [w.user.credits]);
  if (!data) return <Loading error="" reload={() => undefined} />;
  return (
    <>
      <Heading title="钱包与账单" hint="每一笔积分去哪了，都在这里。" />
      <section className="block balance">
        <div>
          <span className="hint">可用积分</span>
          <div className="big">{fmt(data.credits)}</div>
        </div>
        <button className="btn primary" onClick={w.recharge}>
          充值或兑换
        </button>
      </section>
      <section className="block">
        <Segment
          label="钱包明细"
          value={section}
          onChange={(value) => setSection(value as typeof section)}
          options={[
            ["ledger", "积分流水"],
            ["calls", "调用日志"],
            ["security", "安全日志"],
          ]}
        />
        {section === "ledger" ? (
          <Table headers={["时间", "事项", "来源", "渠道", "积分"]}>
            {data.ledger.map((item) => (
              <tr key={item.id}>
                <td>{date(item.createdAt)}</td>
                <td>{item.label}</td>
                <td>{item.via}</td>
                <td>{item.channel}</td>
                <td className="num">{item.delta}</td>
              </tr>
            ))}
          </Table>
        ) : section === "calls" ? (
          <Table headers={["时间", "模型", "来源", "耗时", "状态", "积分"]}>
            {data.generationLogs.map((item) => (
              <tr key={item.id}>
                <td>{date(item.createdAt)}</td>
                <td>{item.model}</td>
                <td>{item.source}</td>
                <td>{item.latencyMs} ms</td>
                <td>
                  {item.status === "success"
                    ? "成功"
                    : item.status === "safety_blocked"
                      ? "安全拦截"
                      : "失败"}
                </td>
                <td>{item.creditsCharged}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <Table headers={["时间", "事件", "详情", "IP"]}>
            {data.auditLogs.map((item) => (
              <tr key={item.id}>
                <td>{date(item.createdAt)}</td>
                <td>{item.action}</td>
                <td>{item.detail}</td>
                <td>{item.ip}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>
    </>
  );
}
