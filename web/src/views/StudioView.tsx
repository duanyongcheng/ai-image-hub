import { useEffect, useRef, useState, type PointerEvent } from "react";
import type {
  AssetDetailResponse,
  AssetDto,
  GenerateImageInput,
  ModelFamily,
  StudioOp,
} from "@prismforge/shared";
import {
  calculateTotalCredits,
  DEFAULT_MODELS,
  GEMINI_ASPECTS,
  GEMINI_IMAGE_SIZES,
  GENERATION_COUNTS,
  OPENAI_BACKGROUNDS,
  OPENAI_FORMATS,
  OPENAI_QUALITIES,
  OPENAI_SIZES,
  PROTOCOL_ENDPOINTS,
} from "@prismforge/shared";
import { api, readImage, upload } from "../lib/api";
import { messageOf } from "../lib/hooks";
import { useWorkspace, opLabel, sourceLabel } from "../lib/workspace";
import { Icon } from "../lib/icons";
import { toast } from "../components/Toast";
import { AssetInfo, Prompt } from "../components/AssetInfo";
import { IconButton, Segment } from "../components/UI";
import { Modal } from "../components/Modal";

interface Props {
  requested: string | null;
  tool: string | null;
}
const ratio = (value: string) => {
  const [a, b] = value.split(":").map(Number);
  return a / b;
};
export function StudioView({ requested, tool: initialTool }: Props) {
  const w = useWorkspace();
  const [tool, setTool] = useState<StudioOp>(
    initialTool === "refine" || initialTool === "mask" ? initialTool : "create",
  );
  const [family, setFamily] = useState<ModelFamily>("gemini");
  const [model, setModel] = useState("");
  const [prompt, setPrompt] = useState("");
  const [aspect, setAspect] = useState("1:1");
  const [imageSize, setImageSize] = useState<"1K" | "2K" | "4K">("2K");
  const [size, setSize] = useState("auto");
  const [quality, setQuality] = useState<"low" | "medium" | "high" | "auto">(
    "high",
  );
  const [format, setFormat] = useState<"png" | "webp" | "jpeg">("png");
  const [background, setBackground] = useState<
    "auto" | "opaque" | "transparent"
  >("auto");
  const [compression, setCompression] = useState(80);
  const [count, setCount] = useState(1);
  const hasSystemFor = (targetFamily: ModelFamily) =>
    w.catalog.systemChannels.some(
      (channel) =>
        channel.status !== "offline" &&
        channel.family === targetFamily &&
        channel.models.length > 0,
    );
  const hasOwnFor = (targetFamily: ModelFamily) =>
    w.catalog.userChannels.some((channel) =>
      channel.families.includes(targetFamily),
    );
  const [tier, setTier] = useState<"system" | "own">(() =>
    !hasSystemFor("gemini") && hasOwnFor("gemini") ? "own" : "system",
  );
  const [ownId, setOwnId] = useState("");
  const [systemId, setSystemId] = useState("");
  const [refs, setRefs] = useState<string[]>([]);
  const [referenceImagesDataUrls, setReferenceImagesDataUrls] = useState<
    string[]
  >([]);
  const [refModal, setRefModal] = useState(false);
  const [detail, setDetail] = useState<AssetDetailResponse>();
  const [compare, setCompare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<string[]>([]);
  const [maskTool, setMaskTool] = useState<"brush" | "eraser">("brush");
  const [brush, setBrush] = useState(40);
  const [maskData, setMaskData] = useState("");
  const refUploadRef = useRef<HTMLInputElement>(null);
  const baseUploadRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const undo = useRef<ImageData[]>([]);
  const lastPt = useRef<[number, number] | null>(null);
  const drawing = useRef(false);
  const active =
    detail?.asset ||
    w.assets.find((asset) => asset.id === (requested || w.currentId)) ||
    w.assets[0];
  const versions =
    detail?.versions ||
    w.assets
      .filter((asset) => active && asset.rootId === active.rootId)
      .sort((a, b) => (a.versionIndex || 0) - (b.versionIndex || 0));
  const shown =
    compare && versions.length > 1 ? versions[versions.length - 2] : active;
  const own = w.catalog.userChannels.filter((channel) =>
    channel.families.includes(family),
  );
  const activeOwnId = own.some((channel) => channel.id === ownId) ? ownId : "";
  const customChannels =
    tier === "own"
      ? activeOwnId
        ? own.filter((channel) => channel.id === activeOwnId)
        : own
      : [];
  const customModels = customChannels
    .flatMap((channel) => channel.customModels)
    .filter((id, index, all) => all.indexOf(id) === index)
    .map((id) => ({
      id,
      family,
      name: id,
      price: 0,
      enabled: true,
      isCustom: true,
    }));
  const onlineSystemChannels = w.catalog.systemChannels.filter(
    (channel) => channel.status !== "offline" && channel.family === family,
  );
  const systemModelIds = new Set(
    onlineSystemChannels.flatMap((channel) =>
      channel.models.map((item) => item.id),
    ),
  );
  const catalogFamilyModels = w.catalog.models.filter(
    (item) => item.family === family,
  );
  const fallbackFamilyModels = DEFAULT_MODELS.filter(
    (item) => item.family === family,
  ).map((item) => ({
    id: item.id,
    family: item.family,
    name: item.name,
    price: item.defaultPrice,
    enabled: true,
  }));
  const builtInFamilyModels =
    catalogFamilyModels.length > 0 ? catalogFamilyModels : fallbackFamilyModels;
  const systemAvailableModels = builtInFamilyModels.filter((item) =>
    systemModelIds.has(item.id),
  );
  const baseModels =
    tier === "system" && systemAvailableModels.length > 0
      ? systemAvailableModels
      : builtInFamilyModels;
  const models = [
    ...baseModels,
    ...customModels.filter(
      (custom) => !baseModels.some((item) => item.id === custom.id),
    ),
  ];
  const selectedModel =
    (models.some((item) => item.id === model) ? model : "") ||
    models[0]?.id ||
    DEFAULT_MODELS.find((item) => item.family === family)?.id ||
    "";
  const system = onlineSystemChannels.filter((channel) =>
    channel.models.some((item) => item.id === selectedModel),
  );
  const activeSystemId = system.some((channel) => channel.id === systemId) ? systemId : "";
  const selectedPrice =
    models.find((item) => item.id === selectedModel)?.price || 0;
  const price = calculateTotalCredits({
    channelTier: tier,
    basePrice: selectedPrice,
    family,
    imageSize,
    quality,
    op: tool,
    count,
  });
  const limit = family === "gemini" ? 8 : 16;
  const refCount = refs.length + referenceImagesDataUrls.length;
  const canGenerate =
    !busy &&
    !!selectedModel &&
    !!prompt.trim() &&
    (tool !== "mask" || !!maskData) &&
    (tier === "own"
      ? own.length > 0
      : system.length > 0 && w.user.credits >= price);

  useEffect(() => {
    if (requested && w.assets.some((asset) => asset.id === requested))
      w.select(requested);
  }, [requested, w.assets, w]);
  useEffect(() => {
    if (active)
      api<AssetDetailResponse>("/assets/" + active.id)
        .then(setDetail)
        .catch(() => undefined);
  }, [active?.id]);
  useEffect(() => {
    if (active) setFamily(active.family);
  }, [active?.id]);
  useEffect(() => {
    if (tier === "system" && !hasSystemFor(family) && hasOwnFor(family)) {
      setTier("own");
    } else if (tier === "own" && !hasOwnFor(family) && hasSystemFor(family)) {
      setTier("system");
    }
  }, [family, w.catalog.systemChannels, w.catalog.userChannels]);
  useEffect(() => {
    const refresh = () => w.refreshAssets();
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 15000);
    return () => {
      window.removeEventListener("focus", refresh);
      window.clearInterval(timer);
    };
  }, [w]);
  useEffect(() => {
    if (tool !== "mask") return;
    const canvas = canvasRef.current;
    const frame = canvas?.parentElement;
    if (!canvas || !frame) return;
    const resize = () => {
      const rect = frame.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(rect.width * 2));
      canvas.height = Math.max(1, Math.floor(rect.height * 2));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [tool, active?.id]);

  function scanCanvasMask(canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");
    if (!context) return;
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let found = false;
    for (let index = 3; index < pixels.length; index += 4)
      if (pixels[index] > 0) {
        found = true;
        break;
      }
    setMaskData(found ? canvas.toDataURL("image/png") : "");
  }
  function point(event: PointerEvent, canvas: HTMLCanvasElement) {
    const rect = canvas.getBoundingClientRect();
    return [
      ((event.clientX - rect.left) * canvas.width) / rect.width,
      ((event.clientY - rect.top) * canvas.height) / rect.height,
    ] as [number, number];
  }
  function draw(event: PointerEvent) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const next = point(event, canvas);
    const previous = lastPt.current || next;
    context.globalCompositeOperation =
      maskTool === "eraser" ? "destination-out" : "source-over";
    context.strokeStyle = "rgb(255, 92, 72)";
    context.lineWidth =
      (brush * canvas.width) / canvas.getBoundingClientRect().width;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(previous[0], previous[1]);
    context.lineTo(next[0], next[1]);
    context.stroke();
    lastPt.current = next;
    scanCanvasMask(canvas);
  }
  function begin(event: PointerEvent) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(event.pointerId);
    const context = canvas.getContext("2d");
    if (context)
      undo.current = [
        ...undo.current,
        context.getImageData(0, 0, canvas.width, canvas.height),
      ].slice(-20);
    drawing.current = true;
    lastPt.current = null;
    draw(event);
  }
  function move(event: PointerEvent) {
    if (drawing.current) draw(event);
  }
  function end() {
    drawing.current = false;
    lastPt.current = null;
    if (canvasRef.current) scanCanvasMask(canvasRef.current);
  }
  function undoMask() {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const image = undo.current.pop();
    if (canvas && context && image) {
      context.putImageData(image, 0, 0);
      scanCanvasMask(canvas);
    }
  }
  function invertMask() {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    undo.current = [
      ...undo.current,
      context.getImageData(0, 0, canvas.width, canvas.height),
    ].slice(-20);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    for (let index = 0; index < image.data.length; index += 4) {
      if (image.data[index + 3] > 0) image.data[index + 3] = 0;
      else {
        image.data[index] = 255;
        image.data[index + 1] = 92;
        image.data[index + 2] = 72;
        image.data[index + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
    scanCanvasMask(canvas);
  }
  function clearMask() {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    undo.current = [
      ...undo.current,
      context.getImageData(0, 0, canvas.width, canvas.height),
    ].slice(-20);
    context.clearRect(0, 0, canvas.width, canvas.height);
    setMaskData("");
  }
  function reuse() {
    if (!active) return;
    setFamily(active.family);
    setModel(active.model);
    setPrompt(active.prompt);
    setTool("create");
    toast("已把提示词和模型带回新建");
  }
  async function uploadBase(file: File) {
    try {
      const result = await upload(file);
      w.refreshAssets();
      w.select(result.asset.id);
      setDetail(result);
      toast("底图已上传");
    } catch (error) {
      toast(messageOf(error), true);
    }
  }
  async function generate() {
    if (!canGenerate || (!active && tool !== "create")) return;
    setBusy(true);
    try {
      const input: GenerateImageInput = {
        op: tool,
        prompt: prompt.trim(),
        family,
        model: selectedModel,
        channelTier: tier,
        systemChannelId: tier === "system" && activeSystemId ? activeSystemId : undefined,
        userChannelId: tier === "own" && activeOwnId ? activeOwnId : undefined,
        baseAssetId: tool === "create" ? undefined : active?.id,
        referenceAssetIds: refs,
        referenceImagesDataUrls,
        maskDataUrl: tool === "mask" ? maskData : undefined,
        aspect: family === "gemini" ? aspect : undefined,
        imageSize: family === "gemini" ? imageSize : undefined,
        size: family === "openai" ? size : undefined,
        quality: family === "openai" ? quality : undefined,
        format: family === "openai" ? format : undefined,
        background: family === "openai" ? background : undefined,
        compression:
          family === "openai" && format !== "png" ? compression : undefined,
        count: tool === "create" ? count : 1,
      };
      const result = await api<{
        assets: AssetDto[];
        activeAsset: AssetDto;
        versions: AssetDto[];
        creditsRemaining: number;
      }>("/generations", "POST", input);
      w.updateCredits(result.creditsRemaining);
      w.refreshAssets();
      w.select(result.activeAsset.id);
      setDetail({ asset: result.activeAsset, versions: result.versions });
      setFresh(result.assets.map((asset) => asset.id));
      setPrompt("");
      setMaskData("");
      setReferenceImagesDataUrls([]);
      toast("已保存到资产库 · " + result.activeAsset.id);
      window.setTimeout(() => setFresh([]), 1600);
    } catch (error) {
      toast(messageOf(error), true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="studio">
      <aside className="controls">
        <div className="controls-scroll">
          <Segment
            label="创作方式"
            value={tool}
            onChange={(value) => setTool(value as StudioOp)}
            options={[
              [
                "create",
                <>
                  <Icon name="sparkles" size={15} />
                  新建
                </>,
              ],
              [
                "refine",
                <>
                  <Icon name="wand" size={15} />
                  对话微调
                </>,
                !active,
              ],
              [
                "mask",
                <>
                  <Icon name="brush" size={15} />
                  局部重绘
                </>,
                !active,
              ],
            ]}
          />
          {tool === "create" ? (
            <>
              <div className="sec">
                <label className="lbl" htmlFor="prompt">
                  描述画面
                </label>
                <textarea
                  id="prompt"
                  className="textarea"
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  placeholder="主体、光线、构图、材质……"
                />
              </div>
              <div className="sec">
                <div className="sec-head">
                  <span className="lbl">参考图</span>
                  <span className="hint">
                    {refCount} / {limit}
                  </span>
                </div>
                <div className="refs">
                  {refs.map((id) => {
                    const asset = w.assets.find((item) => item.id === id);
                    return (
                      asset && (
                        <div className="ref" key={id}>
                          <img src={asset.thumbUrl} alt="" />
                          <IconButton
                            icon="x"
                            label="移除参考图"
                            size={12}
                            onClick={() =>
                              setRefs((current) =>
                                current.filter((item) => item !== id),
                              )
                            }
                          />
                        </div>
                      )
                    );
                  })}
                  {referenceImagesDataUrls.map((dataUrl, index) => (
                    <div className="ref" key={dataUrl}>
                      <img src={dataUrl} alt="本地参考图" />
                      <IconButton
                        icon="x"
                        label="移除参考图"
                        size={12}
                        onClick={() =>
                          setReferenceImagesDataUrls((current) =>
                            current.filter((_, item) => item !== index),
                          )
                        }
                      />
                    </div>
                  ))}
                </div>
                <div className="row">
                  <button
                    className="btn ghost sm"
                    disabled={refCount >= limit}
                    onClick={() => setRefModal(true)}
                  >
                    从资产库选择参考图
                  </button>
                  <button
                    className="btn ghost sm"
                    disabled={refCount >= limit}
                    onClick={() => refUploadRef.current?.click()}
                  >
                    从本地上传图片
                  </button>
                  <input
                    ref={refUploadRef}
                    hidden
                    type="file"
                    accept="image/*"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file)
                        readImage(file)
                          .then((dataUrl) =>
                            setReferenceImagesDataUrls((current) =>
                              current.length + refs.length < limit
                                ? [...current, dataUrl]
                                : current,
                            ),
                          )
                          .catch((error) => toast(messageOf(error), true));
                      event.currentTarget.value = "";
                    }}
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="sec">
                <span className="lbl">基于当前版本</span>
                {active && (
                  <div className="base-chip">
                    <img src={active.thumbUrl} alt="" />
                    <div>
                      <b>
                        v{active.versionIndex} · {active.title}
                      </b>
                      <small className="mono">{active.id}</small>
                    </div>
                  </div>
                )}
              </div>
              {tool === "refine" && (
                <div className="sec">
                  <span className="lbl">之前的修改</span>
                  <div className="thread">
                    {versions
                      .filter((version) => version.op !== "create")
                      .slice(-3)
                      .map((version) => (
                        <div className="msg" key={version.id}>
                          <b>v{version.versionIndex}</b>
                          {version.prompt}
                        </div>
                      ))}
                  </div>
                </div>
              )}
              {tool === "mask" && (
                <div className="note">
                  <Icon name="brush" size={16} />
                  在画布上涂抹要修改的区域，再描述它应该变成什么。
                </div>
              )}
              <div className="sec">
                <label className="lbl" htmlFor="prompt">
                  {tool === "refine"
                    ? "下一步想怎么改"
                    : "涂抹的区域要变成什么"}
                </label>
                <textarea
                  id="prompt"
                  className="textarea"
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  placeholder="例如：把天空换成黄昏"
                />
              </div>
            </>
          )}
          <div className="sec">
            <span className="lbl">模型与协议</span>
            <Segment
              label="模型系列"
              value={family}
              onChange={(value) => {
                setFamily(value as ModelFamily);
                setModel("");
              }}
              options={[
                ["gemini", "Gemini"],
                ["openai", "GPT Image"],
              ]}
            />
            <select
              className="select"
              value={selectedModel}
              onChange={(event) => setModel(event.target.value)}
            >
              {models.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {tier === "system" ? " · " + item.price + " 积分" : ""}
                </option>
              ))}
            </select>
            <p className="hint">
              {family === "openai" && tool !== "create"
                ? "OpenAI /v1/images/edits"
                : family === "openai"
                  ? "OpenAI /v1/images/generations"
                  : PROTOCOL_ENDPOINTS.gemini}
            </p>
            {tool === "create" && (
              <div className="params">
                {family === "gemini" ? (
                  <>
                    <div className="field full">
                      <span>画面比例</span>
                      <div className="aspects">
                        {GEMINI_ASPECTS.map((value) => (
                          <button
                            key={value}
                            aria-pressed={aspect === value}
                            onClick={() => setAspect(value)}
                          >
                            <i
                              style={{
                                width: Math.min(24, 24 * ratio(value)),
                                height: Math.min(24, 24 / ratio(value)),
                              }}
                            />
                            {value}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="field full">
                      <span>清晰度</span>
                      <Segment
                        label="清晰度"
                        value={imageSize}
                        onChange={(value) =>
                          setImageSize(value as typeof imageSize)
                        }
                        options={GEMINI_IMAGE_SIZES.map(
                          (value) => [value, value] as const,
                        )}
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <label className="field full">
                      <span>尺寸</span>
                      <select
                        className="select"
                        value={size}
                        onChange={(event) => setSize(event.target.value)}
                      >
                        {OPENAI_SIZES.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      <span>质量</span>
                      <select
                        className="select"
                        value={quality}
                        onChange={(event) =>
                          setQuality(event.target.value as typeof quality)
                        }
                      >
                        {OPENAI_QUALITIES.map((value) => (
                          <option key={value}>{value}</option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      <span>输出格式</span>
                      <select
                        className="select"
                        value={format}
                        onChange={(event) =>
                          setFormat(event.target.value as typeof format)
                        }
                      >
                        {OPENAI_FORMATS.map((value) => (
                          <option key={value}>{value}</option>
                        ))}
                      </select>
                    </label>
                    <label className="field full">
                      <span>背景</span>
                      <select
                        className="select"
                        value={background}
                        onChange={(event) =>
                          setBackground(event.target.value as typeof background)
                        }
                      >
                        {OPENAI_BACKGROUNDS.map((value) => (
                          <option
                            key={value}
                            disabled={
                              value === "transparent" && format === "jpeg"
                            }
                          >
                            {value}
                          </option>
                        ))}
                      </select>
                    </label>
                    {format !== "png" && (
                      <div className="field full">
                        <span>压缩质量 {compression}%</span>
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={compression}
                          onChange={(event) =>
                            setCompression(+event.target.value)
                          }
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
            {tool === "create" && (
              <Segment
                label="生成张数"
                value={count}
                onChange={(value) => setCount(value as number)}
                options={GENERATION_COUNTS.map(
                  (value) => [value, value + " 张"] as const,
                )}
              />
            )}{" "}
            {tool !== "create" && (
              <p className="hint">
                沿用当前版本的比例与清晰度：{active?.params}
              </p>
            )}
            {tool === "mask" && family === "gemini" && (
              <div className="note">
                <Icon name="info" size={16} />
                Gemini 不支持像素级蒙版：涂抹区域只作为位置提示。
              </div>
            )}
          </div>
        </div>
        <div className="controls-foot">
          <Segment
            label="渠道"
            value={tier}
            onChange={(value) => setTier(value as "system" | "own")}
            options={[
              ["system", "系统渠道"],
              ["own", "我的 Key"],
            ]}
          />
          {tier === "system" && system.length > 0 && (
            <select className="select" value={activeSystemId} onChange={(event) => setSystemId(event.target.value)}>
              <option value="">{system.length > 1 ? "自动轮询（" + system.length + " 个可用渠道）" : "自动轮询"}</option>
              {system.map((channel) => <option key={channel.id} value={channel.id}>{channel.name} · {channel.kindLabel}{channel.status === "demo" ? " · 沙箱" : ""}</option>)}
            </select>
          )}
          {tier === "own" && own.length > 0 && (
            <select
              className="select"
              value={activeOwnId}
              onChange={(event) => setOwnId(event.target.value)}
            >
              <option value="">{own.length > 1 ? "自动轮询（" + own.length + " 个个人渠道）" : "自动轮询"}</option>
              {own.map((channel) => (
                <option key={channel.id} value={channel.id}>
                  {channel.name} · {channel.kindLabel}
                </option>
              ))}
            </select>
          )}
          <button className="cta" disabled={!canGenerate} onClick={generate}>
            <span>{busy ? "正在显影…" : opLabel[tool]}</span>
            <span className="cost credit">
              {tier === "own"
                ? "0 积分 · 自有 Key"
                : system.length === 0
                  ? "渠道不可用"
                  : w.user.credits < price
                    ? "积分不足"
                    : "−" + price + " 积分"}
            </span>
          </button>
          <p className="hint">
            {tier === "own" && own.length === 0
              ? "请先在「设置 → 渠道」添加个人渠道"
              : tier === "system" && system.length === 0
                ? own.length > 0
                  ? "当前系列暂无可用系统渠道，请切换到「我的 Key」"
                  : "当前系列暂无可用系统渠道，请添加个人渠道或由管理员启用系统渠道"
                : !prompt.trim()
                  ? "先写一句画面描述"
                  : tool === "mask" && !maskData
                    ? "先在画布上涂抹要修改的区域"
                    : ""}
          </p>
        </div>
      </aside>
      <section className="stage-col">
        <div className="stage-bar">
          <span className="title">{active?.title || "新建作品"}</span>
          {active && <span className="badge">v{active.versionIndex}</span>}
          <span className="sp" />
          <button
            className="btn ghost sm"
            onClick={() => baseUploadRef.current?.click()}
          >
            <Icon name="upload" size={16} />
            上传底图
          </button>
          {versions.length > 1 && (
            <IconButton
              icon="compare"
              label="对比上一版"
              aria-pressed={compare}
              onClick={() => setCompare((value) => !value)}
            />
          )}
          {active && (
            <IconButton
              icon="heart"
              label="收藏"
              className="fav"
              aria-pressed={active.favorite}
              onClick={() =>
                api("/assets/" + active.id + "/favorite", "PATCH", {
                  favorite: !active.favorite,
                }).then(() => w.refreshAssets())
              }
            />
          )}
          {active && (
            <a
              className="icon-btn"
              href={"/api/assets/" + active.id + "/download"}
              download
              aria-label="下载原图"
              title="下载原图"
            >
              <Icon name="download" />
            </a>
          )}
        </div>
        <div className="stage">
          {shown ? (
            <div
              className={
                "frame " +
                (busy ? "busy " : "") +
                (fresh.includes(shown.id) ? "reveal" : "")
              }
              style={{ aspectRatio: shown.ratio, width: "min(100%, 900px)" }}
            >
              <img src={shown.imageUrl} alt={shown.title} />
              {busy && (
                <div className="developing">
                  <b>正在显影…</b>
                  <div className="bar">
                    <i />
                  </div>
                </div>
              )}
              {tool === "mask" && !compare && (
                <canvas
                  ref={canvasRef}
                  onPointerDown={begin}
                  onPointerMove={move}
                  onPointerUp={end}
                  onPointerCancel={end}
                />
              )}
            </div>
          ) : (
            <div className="empty">
              <Icon name="image" size={34} />
              <p>开始新建，或上传一张底图</p>
            </div>
          )}
          {tool === "mask" && shown && (
            <div className="mask-bar">
              <IconButton
                icon="brush"
                label="画笔"
                aria-pressed={maskTool === "brush"}
                onClick={() => setMaskTool("brush")}
              />
              <IconButton
                icon="eraser"
                label="橡皮"
                aria-pressed={maskTool === "eraser"}
                onClick={() => setMaskTool("eraser")}
              />
              <input
                type="range"
                min="8"
                max="120"
                value={brush}
                onChange={(event) => setBrush(+event.target.value)}
              />
              <IconButton icon="undo" label="撤销" onClick={undoMask} />
              <IconButton icon="invert" label="反选蒙版" onClick={invertMask} />
              <IconButton icon="trash" label="清空蒙版" onClick={clearMask} />
            </div>
          )}
        </div>
        <div className="stage-foot">
          <span>
            {shown && (
              <>
                v{shown.versionIndex} · {opLabel[shown.op]} ·{" "}
                {sourceLabel(shown)}
              </>
            )}
          </span>
          <span className="sp" />
          <span className="mono">{shown?.id}</span>
        </div>
        <input
          ref={baseUploadRef}
          hidden
          type="file"
          accept="image/*"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) uploadBase(file);
            event.currentTarget.value = "";
          }}
        />
      </section>
      <aside className="inspector">
        <div className="ins-sec">
          <div className="sec-head">
            <span className="lbl">版本</span>
            <span className="hint">{versions.length} 个</span>
          </div>
          <div className="tl-list">
            {versions
              .slice()
              .reverse()
              .map((version) => (
                <button
                  className={
                    "tl-item " +
                    (version.source === "mcp" ? "agent" : "") +
                    (fresh.includes(version.id) ? " fresh" : "")
                  }
                  key={version.id}
                  onClick={() => {
                    w.select(version.id);
                    api<AssetDetailResponse>("/assets/" + version.id).then(
                      setDetail,
                    );
                  }}
                >
                  <img src={version.thumbUrl} alt="" />
                  <span>
                    <b>
                      v{version.versionIndex} · {opLabel[version.op]}
                    </b>
                    <small>{sourceLabel(version)}</small>
                  </span>
                </button>
              ))}
          </div>
        </div>
        {active && (
          <>
            <div className="ins-sec">
              <span className="lbl">当前版本 v{active.versionIndex}</span>
              <AssetInfo asset={active} />
            </div>
            <div className="ins-sec">
              <Prompt asset={active} />
              <button className="btn ghost sm" onClick={reuse}>
                复用参数
              </button>
            </div>
          </>
        )}
      </aside>
      {refModal && (
        <Modal
          title="从资产库选择参考图"
          wide
          onClose={() => setRefModal(false)}
        >
          <div className="pick-grid">
            {w.assets
              .filter((asset) => !refs.includes(asset.id) && refCount < limit)
              .map((asset) => (
                <button
                  className="pick"
                  key={asset.id}
                  onClick={() => {
                    setRefs((current) => [...current, asset.id]);
                    setRefModal(false);
                  }}
                >
                  <img src={asset.thumbUrl} alt={asset.title} />
                  <span>{asset.title}</span>
                </button>
              ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
