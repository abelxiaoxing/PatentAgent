import {
  createEmptyChapters,
  type PatentProject,
  type TechnicalIdea,
} from '../lib/patentStructure';

export const SAMPLE_RAW_DISCLOSURE = `我们针对大型风电齿轮箱、石化高速离心压缩机等变转速、变负载工业旋转机械研发了一套基于自适应多模态传感融合的预测性维护系统及方法。

一、工程痛点与背景
目前风场与工厂普遍采用压电式单点振动加速度传感器 + 固定 RMS 阈值告警，或按固定周期进行离线人工手持频谱点检。
实际运维中存在三大痛点：
1. 滚动轴承早期微裂纹萌生或润滑油膜局部破裂阶段，低频振动幅值增量极微弱，能量主要集中在高频应力波（100kHz~450kHz）和局部微温升，单点振动信号极易被齿轮啮合谐波和机舱背景噪声淹没，早期故障经常漏报。
2. 旋转机械长期处于变转速、变扭矩的非平稳运行工况，传统时域 FFT 频谱分析会产生严重的频谱涂抹（频率模糊）现象，静态阈值无法区分正常工况跃变与真实结构损伤，导致变工况综合误报率超过 20%。
3. 缺少多物理场信号的微秒级时间对齐与剩余使用寿命（RUL）定量预测能力，只能依赖事后抢修或过度定期拆检，非计划停机损失巨大。

二、核心技术架构与参数
1. 多模态同步采集模块（10）：在高速轴输入/输出端轴承座正交刚性安装量程 ±50g、采样率 25.6 kHz 的三轴 MEMS 振动传感器；在承载区轴承外圈壳体耦合安装谐振频率 150 kHz、频带 100 kHz～450 kHz、采样率 1 MHz、前置增益 40 dB 的宽带高频声发射（AE）传感器；在箱体侧视窗布设帧率 10 Hz、精度 ±0.3℃ 的 8×8 非接触式红外测温阵列。所有通道经工业交换机接入 IEEE 1588 PTPv2 主时钟源，硬件级同步时钟抖动控制在 500 纳秒以内（步骤 S101）。
2. 工况感知自适应滤波单元（20）：部署于机舱边缘计算网关（ARM 八核处理器 + 6 TOPS NPU），通过 Modbus-TCP 接口以 50 Hz 周期轮询主控 PLC 实时转速与负载扭矩。当转速偏离额定转速超过 ±5% 时，依据编码器键相脉冲执行每转 1024 点等角度插值阶次重采样，消除变转速频谱涂抹；并按转速区间自适应切换 3～5 层 Sym8 小波包分解深度与软阈值去噪系数，剥离啮合谐波与电磁干扰（步骤 S102）。
3. 跨模态注意力特征融合引擎（30）：以 10 秒滑动窗口分别提取角域振动阶次包络峭度、声发射振铃计数与能量释放率、红外温升斜率三类互补特征向量；在线评估各通道局部信噪比，通过轻量化多头注意力层动态生成和为 1 的归一化融合权重；当任一通道因外部敲击或环境温差扰动导致局部信噪比低于预设门限时，其权重自动衰减至 0.1 以下，输出抗干扰融合健康指标向量（步骤 S103）。
4. 退化趋势预测与分级决策模块（40）：将融合健康指标序列输入双层 LSTM 退化网络，结合同类轴承历史全寿命退化先验，输出未来 90 天内 90% 置信度的剩余使用寿命（RUL）区间及故障部件定位（内圈/外圈/滚动体/保持架）。分级联动策略：RUL > 30 天推送一级“状态观察”工单；7 天 ≤ RUL ≤ 30 天生成二级“计划润滑/紧固检修”工单；RUL < 7 天或温升斜率超红线时向 SCADA 下发三级“紧急降载/停机”控制指令（步骤 S104）。

三、现场实测效果
在 12 台 3.5MW 风电齿轮箱连续 12 个月的实际运行验证中：早期轴承剥落预警提前量由传统单振动方案的平均 4 天提升至 28 天；变工况综合误报率从 21.4% 降至 2.6%；设备非计划停机时间减少 62%，单台机组年均维护成本降低约 18 万元。`;

export const SAMPLE_IDEA: TechnicalIdea = {
  topic: '一种基于自适应多模态传感融合的工业旋转机械预测性维护系统及方法',
  technicalField: '工业物联网、旋转机械状态监测与预测性维护技术领域',
  backgroundAndPainPoints:
    '大型风电齿轮箱、离心压缩机等工业旋转机械目前主要依赖单点压电振动加速度传感器结合静态阈值告警，或按固定周期进行离线人工巡检。在变转速、变负载工况下，单一振动信号易受齿轮啮合谐波与机舱结构噪声干扰，且时域分析存在严重频谱涂抹，导致早期微裂纹漏报、变工况误报率高达20%以上，缺乏剩余使用寿命（RUL）定量预测能力。',
  coreSolutionPoints:
    '1. 多模态同步采集模块（10）：在轴承座与壳体集成三轴MEMS振动传感器、高频声发射（AE）传感器和红外测温阵列，采用IEEE 1588 PTP硬件时钟同步实现500ns以内微秒级对齐。\n2. 工况感知自适应滤波单元（20）：接入PLC实时转速与扭矩信号，实施角域等角度阶次重采样与3~5层Sym8自适应小波包降噪，消除变转速频谱涂抹。\n3. 跨模态注意力特征融合引擎（30）：在边缘网关在线评估各通道局部信噪比，通过轻量化多头注意力动态分配融合权重，自动抑制受瞬态干扰通道权重。\n4. 退化趋势预测与分级决策模块（40）：基于融合健康指标序列与双层LSTM网络输出未来90天剩余使用寿命置信区间与故障定位，自动联动三级维护策略（状态观察、计划检修、紧急降载停机）。',
  additionalNotes:
    '实测数据：12台3.5MW风电齿轮箱连续12个月测试显示，早期轴承剥落预警提前量由平均4天提升至28天；变工况综合误报率从21.4%降至2.6%；非计划停机时间减少62%，单台年均维护成本降低约18万元。',
};

export function createDemoProject(): PatentProject {
  const now = Date.now();
  const chapters = createEmptyChapters();

  chapters.title = {
    content:
      '一种基于自适应多模态传感融合的工业旋转机械预测性维护系统及方法\n\n**备选名称**：\n1. 面向变工况旋转机械的跨模态注意力故障预警与寿命预测方法\n2. 工业旋转机械多模态同步监测及边缘智能维护决策系统',
    status: 'generated',
    versions: [
      '一种基于自适应多模态传感融合的工业旋转机械预测性维护系统及方法\n\n**备选名称**：\n1. 面向变工况旋转机械的跨模态注意力故障预警与寿命预测方法\n2. 工业旋转机械多模态同步监测及边缘智能维护决策系统',
    ],
    activeVersionIndex: 0,
    updatedAt: now - 50_000,
  };

  chapters.background = {
    content: `## 2.1 对最接近发明的同类现有技术状况加以分析说明
在大型风力发电机组齿轮箱、石化高速离心压缩机及精密机床主轴等工业旋转机械运维领域，目前主流的状态监测方案主要沿用两条技术路线：其一是以压电式单点振动加速度传感器为核心的静态阈值在线监测系统，其通过连续采集轴承座径向振动有效值（RMS）或峰值因子，并与人工经验设定的固定阈值进行比对以触发报警；其二是基于固定运行小时数的周期性人工离线点检与油液铁谱抽检方案，依赖运维人员定期手持频谱仪采集数据并由专家事后研判设备健康状态。上述方案在恒转速、稳载荷工况下能够发现中后期严重结构损伤，但难以满足现代高动态载荷装备对早期微弱故障精准识别与全生命周期运维规划的要求。

## 2.2 实事求是地指出现有技术存在的问题，尽可能分析存在的原因。
结合工程实测与故障机理分析，现有技术在实际应用中暴露出以下结构性缺陷：首先，单一振动传感通道存在物理场感知盲区，在滚动轴承早期微裂纹萌生或润滑油膜局部破裂阶段，低频振动幅值增量极小，主要能量集中于高频应力波与局部微弱温升，导致单振动信号极易被齿轮啮合谐波和机舱背景噪声淹没，早期预警滞后甚至漏报。其次，工业旋转机械长期处于变转速、变扭矩的非平稳运行工况，传统时域频谱分析会产生严重的频谱涂抹（频率模糊）现象，静态阈值告警机制无法解耦正常工况跃变与真实机械退化，致使变工况综合误报率高达 20% 以上。最后，传统方案缺乏多源异构信号的微秒级时间对齐与退化趋势定量预测能力，难以提供可信的剩余使用寿命（RUL）窗口，迫使现场长期依赖事后抢修或过度预防性拆检，显著推高非计划停机损失。`,
    status: 'generated',
    versions: [],
    activeVersionIndex: 0,
    updatedAt: now - 40_000,
  };
  chapters.background.versions = [chapters.background.content];

  chapters.invention = {
    content: `## 3.1 发明目的
鉴于现有技术存在的单一模态抗噪能力弱、变工况频谱涂抹导致误报频发以及早期微弱故障难以定量预测剩余使用寿命等缺陷，本发明的目的在于提供一种基于自适应多模态传感融合的工业旋转机械预测性维护系统及方法，通过多物理场微秒级同步采集、工况自适应角域重构与信噪比感知跨模态融合，显著前移早期故障预警窗口并大幅降低变工况误报率。

## 3.2 技术解决方案
为实现上述发明目的，本发明提供一种边缘-云协同的自适应多模态传感融合预测性维护系统，包括依次信号连接的多模态同步采集模块（10）、工况感知自适应滤波单元（20）、跨模态注意力特征融合引擎（30）以及退化趋势预测与分级决策模块（40）。

具体而言，所述多模态同步采集模块（10）在待监测旋转机械的轴承座及壳体承载区同步布设三轴MEMS振动传感器（采样率 25.6 kHz）、宽带高频声发射传感器（频带 100 kHz～450 kHz，采样率 1 MHz）以及 8×8 非接触式红外测温阵列（测温精度 ±0.3℃），并依托 IEEE 1588 精确时间协议（PTP）实现 500 纳秒以内的硬件级时钟同步，消除多物理场采样时序偏移。

所述工况感知自适应滤波单元（20）经工业总线实时接入设备 PLC 控制系统的瞬时转速与负载扭矩信号，按等角度增量（每转 1024 点）对非平稳时域振动与声发射包络信号执行角域阶次重采样，彻底消除变转速引发的频谱涂抹；随后依据当前转速区间自适应调节 3～5 层 Sym8 小波包分解深度与软阈值去噪系数，有效剥离齿轮啮合背景噪声。

所述跨模态注意力特征融合引擎（30）部署于边缘计算网关，以 10 秒滑动窗口提取角域振动阶次峭度、声发射脉冲能量释放率与红外温升梯度三类互补特征向量，并在线计算各通道局部信噪比，通过轻量化多头注意力层动态生成和为 1 的归一化融合权重：当任一通道因外部敲击或瞬态温差导致信噪比低于预设门限时，其权重自动衰减至 0.1 以下，输出抗干扰的融合健康指标向量。

所述退化趋势预测与分级决策模块（40）基于连续融合健康指标序列与双层 LSTM 退化网络输出未来 90 天的剩余使用寿命（RUL）90% 置信区间及失效部件定位，并依据风险阈值联动 SCADA 系统触发一级“状态观察”、二级“计划润滑/紧固检修”或三级“紧急降载停机”闭环控制指令。

## 3.3 技术效果
与现有技术相比，本发明由于采用了上述技术方案，至少具有以下有益效果：
1. **早期微弱故障预警窗口大幅前移**：由于多模态同步采集模块（10）同步耦合高频声发射、振动阶次与红外温升三类互补物理场特征，在 12 台 3.5MW 风电齿轮箱为期 12 个月的连续实测中，轴承早期剥落预警提前量由传统单振动方案的平均 4 天提升至 28 天。
2. **变工况高鲁棒性与极低误报率**：由于工况感知自适应滤波单元（20）的角域重采样与跨模态注意力特征融合引擎（30）的信噪比动态衰减机制协同作用，有效消除了变转速频谱涂抹及单通道瞬态噪声干扰，变工况综合误报率由 21.4% 降至 2.6%。
3. **运维停机损失显著降低**：由于退化趋势预测与分级决策模块（40）能够提供定量 RUL 置信区间与三级工单闭环联动，现场可在低负荷窗口完成精准预防性检修，设备非计划停机时间减少 62%，单台机组年均运维成本降低约 18 万元。`,
    status: 'generated',
    versions: [],
    activeVersionIndex: 0,
    updatedAt: now - 35_000,
  };
  chapters.invention.versions = [chapters.invention.content];

  chapters.drawings = {
    content: `图 1 为本发明一种基于自适应多模态传感融合的工业旋转机械预测性维护系统的总体架构示意图；

图 2 为本发明跨模态注意力特征融合引擎（30）信噪比感知权重分配与 RUL 退化预测原理图。

**主要附图标记说明**：
10-多模态同步采集模块；20-工况感知自适应滤波单元；30-跨模态注意力特征融合引擎；40-退化趋势预测与分级决策模块。

\`\`\`svg
<svg viewBox="0 0 960 584" width="960" height="584" data-demo-rev="sci-svg-v2">
  <rect data-bg-canvas="true" x="0" y="0" width="960" height="584" fill="#FFFFFF" />
  <rect data-bg-canvas="true" x="0" y="0" width="960" height="584" fill="url(#sci-dot-grid)" />

  <!-- Editorial Masthead (Nature / IEEE Transactions Figure Plate Style) -->
  <text x="28" y="30" font-size="13.5" font-weight="700" fill="#1B2A4A">Fig. 1</text>
  <line x1="74" y1="18" x2="74" y2="33" stroke="#CBD5E1" stroke-width="1.1" />
  <text x="84" y="30" font-size="13.5" font-weight="700" fill="#0F172A">基于自适应多模态传感融合的工业旋转机械预测性维护系统总体架构</text>
  <text x="932" y="30" text-anchor="end" font-size="9.5" font-weight="600" fill="#64748B" letter-spacing="0.6">MULTI-MODAL PHM ARCHITECTURE</text>
  <line x1="28" y1="41" x2="932" y2="41" stroke="#1B2A4A" stroke-width="1.2" />
  <line x1="28" y1="44" x2="932" y2="44" stroke="#E2E8F0" stroke-width="0.7" />

  <!-- Layer 01: Multi-Physics Sensing & PLC Condition Layer -->
  <rect data-subtle-band="true" x="24" y="58" width="912" height="148" rx="6" fill="#F8F9FB" stroke="#CBD5E1" stroke-width="1.05" stroke-dasharray="5 3" />
  <rect data-numeral-badge="true" x="36" y="67" width="22" height="16" rx="3" fill="#1B2A4A" />
  <text x="47" y="78.5" text-anchor="middle" font-size="9.5" font-weight="700" fill="#FFFFFF">01</text>
  <text x="66" y="79" font-size="11" font-weight="700" fill="#1B2A4A">多物理场感知与工况接入层</text>
  <text x="922" y="79" text-anchor="end" font-size="9.5" fill="#64748B">Field Instrumentation &amp; Condition Telemetry</text>

  <!-- Sensor 1: Triaxial MEMS Vibration -->
  <rect x="38" y="94" width="206" height="100" rx="5" fill="#FFFFFF" stroke="#1B2A4A" stroke-width="1.25" filter="url(#sci-shadow-soft)" />
  <rect data-keep-fill="true" x="38" y="94" width="206" height="3" rx="1.5" fill="#1B2A4A" />
  <text x="50" y="114" font-size="11.5" font-weight="700" fill="#0F172A">三轴 MEMS 振动传感</text>
  <text x="50" y="129" font-size="9.6" fill="#475569">轴承座正交刚性安装 · 量程 ±50g</text>
  <!-- Mini Oscilloscope Plot -->
  <line x1="50" y1="142" x2="50" y2="170" stroke="#94A3B8" stroke-width="0.75" />
  <line x1="50" y1="158" x2="162" y2="158" stroke="#CBD5E1" stroke-width="0.7" stroke-dasharray="2 2" />
  <path d="M 52 158 Q 58 143 64 158 T 76 158 Q 82 146 88 158 T 100 158 Q 106 150 112 158 T 124 158 Q 130 153 136 158 T 148 158 T 160 158" fill="none" stroke="#1B2A4A" stroke-width="1.35" />
  <path d="M 52 160 Q 60 166 68 156 T 84 160 T 100 157 T 116 161 T 132 158 T 148 159" fill="none" stroke="#94A3B8" stroke-width="0.9" />
  <line x1="48" y1="175" x2="234" y2="175" stroke="#EEF2F6" stroke-width="0.9" />
  <text x="50" y="187" font-size="9" font-weight="600" fill="#1B2A4A">fs = 25.6 kHz</text>
  <text x="232" y="187" text-anchor="end" font-size="9" fill="#64748B">X / Y / Z 三轴</text>

  <!-- Sensor 2: Broadband Acoustic Emission -->
  <rect x="262" y="94" width="206" height="100" rx="5" fill="#FFFFFF" stroke="#0F6274" stroke-width="1.25" filter="url(#sci-shadow-soft)" />
  <rect data-keep-fill="true" x="262" y="94" width="206" height="3" rx="1.5" fill="#0F6274" />
  <text x="274" y="114" font-size="11.5" font-weight="700" fill="#0F172A">宽带高频声发射传感</text>
  <text x="274" y="129" font-size="9.6" fill="#475569">外圈壳体耦合 · 增益 40 dB</text>
  <!-- Mini AE Burst Plot -->
  <line x1="274" y1="142" x2="274" y2="170" stroke="#94A3B8" stroke-width="0.75" />
  <line x1="274" y1="149" x2="386" y2="149" stroke="#B84A27" stroke-width="0.7" stroke-dasharray="2.5 2" />
  <path d="M 276 162 L 292 162 L 296 144 L 300 169 L 304 141 L 309 167 L 314 155 L 319 164 L 325 162 L 344 162 L 348 150 L 352 168 L 356 154 L 361 163 L 384 162" fill="none" stroke="#0F6274" stroke-width="1.3" />
  <line x1="272" y1="175" x2="458" y2="175" stroke="#EEF2F6" stroke-width="0.9" />
  <text x="274" y="187" font-size="9" font-weight="600" fill="#0F6274">100–450 kHz</text>
  <text x="456" y="187" text-anchor="end" font-size="9" fill="#64748B">fs = 1 MHz</text>

  <!-- Sensor 3: 8x8 Non-contact IR Array -->
  <rect x="486" y="94" width="206" height="100" rx="5" fill="#FFFFFF" stroke="#334155" stroke-width="1.25" filter="url(#sci-shadow-soft)" />
  <rect data-keep-fill="true" x="486" y="94" width="206" height="3" rx="1.5" fill="#334155" />
  <text x="498" y="114" font-size="11.5" font-weight="700" fill="#0F172A">8×8 非接触红外阵列</text>
  <text x="498" y="129" font-size="9.6" fill="#475569">箱体侧视窗热场 · 精度 ±0.3℃</text>
  <!-- Refined 5x3 Thermal Matrix + Colorbar -->
  <rect data-subtle-band="true" x="500" y="140" width="16" height="8" rx="1" fill="#E2E8F0" stroke="#94A3B8" stroke-width="0.4" />
  <rect data-keep-fill="true" x="518" y="140" width="16" height="8" rx="1" fill="#1B2A4A" />
  <rect data-keep-fill="true" x="536" y="140" width="16" height="8" rx="1" fill="#0F6274" />
  <rect data-keep-fill="true" x="554" y="140" width="16" height="8" rx="1" fill="#1B2A4A" />
  <rect data-subtle-band="true" x="572" y="140" width="16" height="8" rx="1" fill="#E2E8F0" stroke="#94A3B8" stroke-width="0.4" />
  <rect data-keep-fill="true" x="500" y="150" width="16" height="8" rx="1" fill="#1B2A4A" />
  <rect data-keep-fill="true" x="518" y="150" width="16" height="8" rx="1" fill="#0F6274" />
  <rect data-keep-fill="true" x="536" y="150" width="16" height="8" rx="1" fill="#B84A27" />
  <rect data-keep-fill="true" x="554" y="150" width="16" height="8" rx="1" fill="#0F6274" />
  <rect data-keep-fill="true" x="572" y="150" width="16" height="8" rx="1" fill="#1B2A4A" />
  <rect data-subtle-band="true" x="500" y="160" width="16" height="8" rx="1" fill="#CBD5E1" stroke="#94A3B8" stroke-width="0.4" />
  <rect data-keep-fill="true" x="518" y="160" width="16" height="8" rx="1" fill="#1B2A4A" />
  <rect data-keep-fill="true" x="536" y="160" width="16" height="8" rx="1" fill="#0F6274" />
  <rect data-subtle-band="true" x="554" y="160" width="16" height="8" rx="1" fill="#CBD5E1" stroke="#94A3B8" stroke-width="0.4" />
  <rect data-subtle-band="true" x="572" y="160" width="16" height="8" rx="1" fill="#E2E8F0" stroke="#94A3B8" stroke-width="0.4" />
  <rect data-keep-fill="true" x="602" y="146" width="68" height="6" rx="2" fill="url(#sci-grad-thermal)" />
  <text x="602" y="164" font-size="8.5" fill="#64748B">32℃</text>
  <text x="670" y="164" text-anchor="end" font-size="8.5" font-weight="600" fill="#B84A27">78℃</text>
  <line x1="496" y1="175" x2="682" y2="175" stroke="#EEF2F6" stroke-width="0.9" />
  <text x="498" y="187" font-size="9" font-weight="600" fill="#334155">10 Hz 热场帧</text>
  <text x="680" y="187" text-anchor="end" font-size="9" fill="#64748B">非接触式</text>

  <!-- PLC Realtime Operating Condition -->
  <rect x="710" y="94" width="212" height="100" rx="5" fill="#FFFFFF" stroke="#B84A27" stroke-width="1.25" stroke-dasharray="4 2.5" filter="url(#sci-shadow-soft)" />
  <rect data-keep-fill="true" x="710" y="94" width="212" height="3" rx="1.5" fill="#B84A27" />
  <text x="722" y="114" font-size="11.5" font-weight="700" fill="#0F172A">主控 PLC 实时工况</text>
  <text x="722" y="129" font-size="9.6" fill="#475569">主轴瞬时转速 / 扭矩 / 键相脉冲</text>
  <!-- Keyphasor Digital Pulse Train -->
  <line x1="722" y1="166" x2="846" y2="166" stroke="#CBD5E1" stroke-width="0.7" />
  <path d="M 724 166 H 736 V 147 H 746 V 166 H 762 V 147 H 772 V 166 H 788 V 147 H 798 V 166 H 814 V 147 H 824 V 166 H 842" fill="none" stroke="#B84A27" stroke-width="1.3" />
  <text x="854" y="159" font-size="8.8" font-weight="600" fill="#B84A27">Keyphasor</text>
  <line x1="720" y1="175" x2="912" y2="175" stroke="#EEF2F6" stroke-width="0.9" />
  <text x="722" y="187" font-size="9" font-weight="600" fill="#B84A27">Modbus-TCP · 50 Hz</text>
  <text x="910" y="187" text-anchor="end" font-size="9" fill="#64748B">工况同步</text>

  <!-- Layer 02: Edge Intelligent Fusion Gateway -->
  <rect data-subtle-band="true" x="24" y="250" width="912" height="170" rx="6" fill="#F8F9FB" stroke="#0F6274" stroke-width="1.1" stroke-dasharray="5 3" />
  <rect data-numeral-badge="true" x="486" y="259" width="22" height="16" rx="3" fill="#0F6274" />
  <text x="497" y="270.5" text-anchor="middle" font-size="9.5" font-weight="700" fill="#FFFFFF">02</text>
  <text x="516" y="271" font-size="11" font-weight="700" fill="#0F6274">边缘智能融合网关</text>
  <text x="922" y="271" text-anchor="end" font-size="9.5" fill="#64748B">ARM 8-Core + 6 TOPS NPU · Edge Runtime</text>

  <!-- Module 10 -->
  <rect x="38" y="290" width="196" height="118" rx="5" fill="#FFFFFF" stroke="#1B2A4A" stroke-width="1.35" filter="url(#sci-shadow-soft)" />
  <circle data-numeral-badge="true" cx="222" cy="290" r="12" fill="#1B2A4A" stroke="#FFFFFF" stroke-width="1.8" />
  <text x="222" y="294" text-anchor="middle" font-size="10" font-weight="700" fill="#FFFFFF">10</text>
  <text x="136" y="313" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">多模态同步采集模块</text>
  <text x="136" y="329" text-anchor="middle" font-size="9.5" fill="#475569">IEEE 1588 PTPv2 硬件授时</text>
  <!-- 3-Channel Clock Sync Graphic -->
  <line x1="56" y1="345" x2="214" y2="345" stroke="#94A3B8" stroke-width="0.9" />
  <line x1="56" y1="355" x2="214" y2="355" stroke="#94A3B8" stroke-width="0.9" />
  <line x1="56" y1="365" x2="214" y2="365" stroke="#94A3B8" stroke-width="0.9" />
  <line x1="88" y1="339" x2="88" y2="371" stroke="#1B2A4A" stroke-width="1.3" stroke-dasharray="2 1.5" />
  <line x1="136" y1="339" x2="136" y2="371" stroke="#1B2A4A" stroke-width="1.3" stroke-dasharray="2 1.5" />
  <line x1="184" y1="339" x2="184" y2="371" stroke="#1B2A4A" stroke-width="1.3" stroke-dasharray="2 1.5" />
  <circle cx="88" cy="345" r="2.2" fill="#1B2A4A" />
  <circle cx="136" cy="355" r="2.2" fill="#0F6274" />
  <circle cx="184" cy="365" r="2.2" fill="#1B2A4A" />
  <line x1="50" y1="384" x2="222" y2="384" stroke="#EEF2F6" stroke-width="0.9" />
  <text x="52" y="398" font-size="9.2" font-weight="600" fill="#1B2A4A">抖动 &lt; 500 ns</text>
  <text x="220" y="398" text-anchor="end" font-size="9.2" font-weight="700" fill="#64748B">S101</text>

  <!-- Module 20 -->
  <rect x="262" y="290" width="196" height="118" rx="5" fill="#FFFFFF" stroke="#0F6274" stroke-width="1.35" filter="url(#sci-shadow-soft)" />
  <circle data-numeral-badge="true" cx="446" cy="290" r="12" fill="#0F6274" stroke="#FFFFFF" stroke-width="1.8" />
  <text x="446" y="294" text-anchor="middle" font-size="10" font-weight="700" fill="#FFFFFF">20</text>
  <text x="360" y="313" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">工况感知自适应滤波单元</text>
  <text x="360" y="329" text-anchor="middle" font-size="9.5" fill="#475569">角域阶次重采样 · Sym8 小波</text>
  <!-- Before/After Order Resampling Spectrum Mini-Plot -->
  <line x1="280" y1="370" x2="440" y2="370" stroke="#94A3B8" stroke-width="0.8" />
  <path d="M 284 368 Q 306 355 326 364 Q 350 350 374 363 Q 402 356 436 368" fill="none" stroke="#94A3B8" stroke-width="1" stroke-dasharray="3 2" />
  <path d="M 284 370 L 306 370 L 311 344 L 316 370 L 352 370 L 358 339 L 364 370 L 400 370 L 405 349 L 410 370 L 436 370" fill="none" stroke="#0F6274" stroke-width="1.45" />
  <line x1="274" y1="384" x2="446" y2="384" stroke="#EEF2F6" stroke-width="0.9" />
  <text x="276" y="398" font-size="9.2" font-weight="600" fill="#0F6274">1024 点/转 · 3–5 层</text>
  <text x="444" y="398" text-anchor="end" font-size="9.2" font-weight="700" fill="#64748B">S102</text>

  <!-- Module 30 -->
  <rect x="486" y="290" width="196" height="118" rx="5" fill="#FFFFFF" stroke="#1B2A4A" stroke-width="1.35" filter="url(#sci-shadow-soft)" />
  <circle data-numeral-badge="true" cx="670" cy="290" r="12" fill="#1B2A4A" stroke="#FFFFFF" stroke-width="1.8" />
  <text x="670" y="294" text-anchor="middle" font-size="10" font-weight="700" fill="#FFFFFF">30</text>
  <text x="584" y="313" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">跨模态注意力融合引擎</text>
  <text x="584" y="329" text-anchor="middle" font-size="9.5" fill="#475569">在线 SNR 评估与多头动态门控</text>
  <!-- Softmax Attention Weight Mini-Chart with Threshold Line -->
  <line x1="510" y1="370" x2="658" y2="370" stroke="#94A3B8" stroke-width="0.8" />
  <line x1="510" y1="363" x2="658" y2="363" stroke="#B84A27" stroke-width="0.8" stroke-dasharray="2.5 2" />
  <rect data-keep-fill="true" x="524" y="346" width="26" height="24" rx="1.5" fill="#1B2A4A" />
  <rect data-keep-fill="true" x="571" y="340" width="26" height="30" rx="1.5" fill="#0F6274" />
  <rect data-keep-fill="true" x="618" y="365" width="26" height="5" rx="1" fill="#B84A27" />
  <text x="537" y="343" text-anchor="middle" font-size="8.2" font-weight="600" fill="#1B2A4A">α₁</text>
  <text x="584" y="337" text-anchor="middle" font-size="8.2" font-weight="600" fill="#0F6274">α₂</text>
  <text x="631" y="360" text-anchor="middle" font-size="8.2" font-weight="600" fill="#B84A27">α₃</text>
  <line x1="498" y1="384" x2="670" y2="384" stroke="#EEF2F6" stroke-width="0.9" />
  <text x="500" y="398" font-size="9.2" font-weight="600" fill="#1B2A4A">10s 滑窗 · Σ αᵢ = 1</text>
  <text x="668" y="398" text-anchor="end" font-size="9.2" font-weight="700" fill="#64748B">S103</text>

  <!-- Module 40 -->
  <rect x="710" y="290" width="212" height="118" rx="5" fill="#FFFFFF" stroke="#B84A27" stroke-width="1.35" filter="url(#sci-shadow-soft)" />
  <circle data-numeral-badge="true" cx="910" cy="290" r="12" fill="#B84A27" stroke="#FFFFFF" stroke-width="1.8" />
  <text x="910" y="294" text-anchor="middle" font-size="10" font-weight="700" fill="#FFFFFF">40</text>
  <text x="816" y="313" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">退化预测与分级决策模块</text>
  <text x="816" y="329" text-anchor="middle" font-size="9.5" fill="#475569">双层 LSTM · 90 天 RUL 部件定位</text>
  <!-- Mini Degradation Trajectory with CI Funnel -->
  <line x1="734" y1="370" x2="898" y2="370" stroke="#94A3B8" stroke-width="0.8" />
  <line x1="734" y1="364" x2="898" y2="364" stroke="#B84A27" stroke-width="0.75" stroke-dasharray="3 2" />
  <path data-curve-fill="true" d="M 806 347 Q 844 351 892 369 L 866 369 Q 832 356 806 347 Z" fill="url(#sci-grad-ci)" stroke="none" />
  <path d="M 738 342 Q 774 343 806 347" fill="none" stroke="#1B2A4A" stroke-width="1.6" />
  <path d="M 806 347 Q 844 354 880 368" fill="none" stroke="#0F6274" stroke-width="1.4" stroke-dasharray="3.5 2" />
  <circle cx="806" cy="347" r="2.6" fill="#1B2A4A" />
  <line x1="722" y1="384" x2="910" y2="384" stroke="#EEF2F6" stroke-width="0.9" />
  <text x="724" y="398" font-size="9.2" font-weight="600" fill="#B84A27">90% CI 置信区间</text>
  <text x="908" y="398" text-anchor="end" font-size="9.2" font-weight="700" fill="#64748B">S104</text>

  <!-- Layer 03: SCADA Tiered Maintenance Loop -->
  <rect data-subtle-band="true" x="24" y="458" width="912" height="106" rx="6" fill="#F8F9FB" stroke="#CBD5E1" stroke-width="1.05" stroke-dasharray="5 3" />
  <rect data-numeral-badge="true" x="36" y="467" width="22" height="16" rx="3" fill="#B84A27" />
  <text x="47" y="478.5" text-anchor="middle" font-size="9.5" font-weight="700" fill="#FFFFFF">03</text>
  <text x="66" y="479" font-size="11" font-weight="700" fill="#0F172A">SCADA 分级运维执行闭环</text>
  <text x="922" y="479" text-anchor="end" font-size="9.5" fill="#64748B">Closed-Loop Maintenance Dispatch</text>

  <!-- Tier 1 -->
  <rect x="42" y="494" width="264" height="56" rx="5" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2" filter="url(#sci-shadow-soft)" />
  <rect data-keep-fill="true" x="42" y="494" width="264" height="2.5" rx="1" fill="#475569" />
  <text x="56" y="517" font-size="11.5" font-weight="700" fill="#0F172A">一级：状态观察</text>
  <text x="294" y="517" text-anchor="end" font-size="9.5" font-weight="700" fill="#475569">RUL &gt; 30d</text>
  <text x="56" y="537" font-size="9.8" fill="#475569">推送在线趋势跟踪工单与基线复核</text>

  <!-- Tier 2 -->
  <rect x="348" y="494" width="264" height="56" rx="5" fill="#FFFFFF" stroke="#0F6274" stroke-width="1.2" filter="url(#sci-shadow-soft)" />
  <rect data-keep-fill="true" x="348" y="494" width="264" height="2.5" rx="1" fill="#0F6274" />
  <text x="362" y="517" font-size="11.5" font-weight="700" fill="#0F172A">二级：计划检修</text>
  <text x="600" y="517" text-anchor="end" font-size="9.5" font-weight="700" fill="#0F6274">7–30d</text>
  <text x="362" y="537" font-size="9.8" fill="#475569">生成润滑紧固工单并同步备件库</text>

  <!-- Tier 3 -->
  <rect x="654" y="494" width="264" height="56" rx="5" fill="#FFFFFF" stroke="#B84A27" stroke-width="1.3" stroke-dasharray="4 2.5" filter="url(#sci-shadow-soft)" />
  <rect data-keep-fill="true" x="654" y="494" width="264" height="2.5" rx="1" fill="#B84A27" />
  <text x="668" y="517" font-size="11.5" font-weight="700" fill="#B84A27">三级：紧急停机联锁</text>
  <text x="906" y="517" text-anchor="end" font-size="9.5" font-weight="700" fill="#B84A27">&lt; 7d / 红线</text>
  <text x="668" y="537" font-size="9.8" fill="#475569">向 SCADA 下发降载限功率或停机指令</text>

  <!-- Orthogonal Bus Connectors: Layer 01 -> Layer 02 -->
  <path d="M 116 194 V 288" fill="none" stroke="#1B2A4A" stroke-width="1.3" marker-end="url(#sci-arrow-navy)" />
  <path d="M 365 194 V 218 H 142 V 288" fill="none" stroke="#0F6274" stroke-width="1.3" marker-end="url(#sci-arrow-teal)" />
  <path d="M 589 194 V 228 H 168 V 288" fill="none" stroke="#334155" stroke-width="1.3" marker-end="url(#sci-arrow-solid)" />
  <path d="M 816 194 V 238 H 360 V 288" fill="none" stroke="#B84A27" stroke-width="1.3" stroke-dasharray="4 2.5" marker-end="url(#sci-arrow-amber)" />
  <rect data-callout="true" x="646" y="228" width="114" height="19" rx="3" fill="#FFFFFF" stroke="#B84A27" stroke-width="0.85" />
  <text x="703" y="240.5" text-anchor="middle" font-size="9.2" font-weight="600" fill="#B84A27">实时转速 / 扭矩</text>

  <!-- Orthogonal Connectors: Inside Layer 02 -->
  <path d="M 234 349 H 260" fill="none" stroke="#1B2A4A" stroke-width="1.45" marker-end="url(#sci-arrow-navy)" />
  <path d="M 458 349 H 484" fill="none" stroke="#0F6274" stroke-width="1.45" marker-end="url(#sci-arrow-teal)" />
  <path d="M 682 349 H 708" fill="none" stroke="#1B2A4A" stroke-width="1.45" marker-end="url(#sci-arrow-navy)" />

  <!-- Orthogonal Bus Connectors: Layer 02 -> Layer 03 with Junction Dots -->
  <path d="M 816 408 V 438" fill="none" stroke="#475569" stroke-width="1.35" />
  <circle cx="816" cy="438" r="2.6" fill="#475569" />
  <path d="M 816 438 H 264 V 492" fill="none" stroke="#475569" stroke-width="1.3" marker-end="url(#sci-arrow-slate)" />
  <path d="M 816 438 H 480 V 492" fill="none" stroke="#0F6274" stroke-width="1.3" marker-end="url(#sci-arrow-teal)" />
  <circle cx="480" cy="438" r="2.4" fill="#0F6274" />
  <path d="M 816 438 V 492" fill="none" stroke="#B84A27" stroke-width="1.4" stroke-dasharray="4 2.5" marker-end="url(#sci-arrow-amber)" />
  <rect data-callout="true" x="328" y="428" width="76" height="18" rx="3" fill="#FFFFFF" stroke="#94A3B8" stroke-width="0.85" />
  <text x="366" y="440" text-anchor="middle" font-size="9.2" font-weight="600" fill="#334155">RUL &gt; 30d</text>
  <rect data-callout="true" x="564" y="428" width="60" height="18" rx="3" fill="#FFFFFF" stroke="#0F6274" stroke-width="0.85" />
  <text x="594" y="440" text-anchor="middle" font-size="9.2" font-weight="600" fill="#0F6274">7–30d</text>
  <rect data-callout="true" x="774" y="428" width="84" height="18" rx="3" fill="#FFFFFF" stroke="#B84A27" stroke-width="0.85" />
  <text x="816" y="440" text-anchor="middle" font-size="9.2" font-weight="600" fill="#B84A27">&lt; 7d / 红线</text>
</svg>
\`\`\`

\`\`\`svg
<svg viewBox="0 0 960 492" width="960" height="492" data-demo-rev="sci-svg-v2">
  <rect data-bg-canvas="true" x="0" y="0" width="960" height="492" fill="#FFFFFF" />
  <rect data-bg-canvas="true" x="0" y="0" width="960" height="492" fill="url(#sci-dot-grid)" />

  <!-- Editorial Masthead -->
  <text x="28" y="30" font-size="13.5" font-weight="700" fill="#1B2A4A">Fig. 2</text>
  <line x1="74" y1="18" x2="74" y2="33" stroke="#CBD5E1" stroke-width="1.1" />
  <text x="84" y="30" font-size="13.5" font-weight="700" fill="#0F172A">跨模态注意力特征融合引擎（30）信噪比感知加权与 RUL 退化预测原理</text>
  <text x="932" y="30" text-anchor="end" font-size="9.5" font-weight="600" fill="#64748B" letter-spacing="0.6">SNR-GATED FUSION &amp; LSTM RUL</text>
  <line x1="28" y1="41" x2="932" y2="41" stroke="#1B2A4A" stroke-width="1.2" />
  <line x1="28" y1="44" x2="932" y2="44" stroke="#E2E8F0" stroke-width="0.7" />

  <!-- Panel (a): Multi-Modal Feature Inputs & Local SNR -->
  <text x="28" y="66" font-size="11.5" font-weight="700" fill="#1B2A4A">(a) 多模态特征输入与局部信噪比</text>

  <!-- Feature X1 -->
  <rect x="28" y="78" width="204" height="104" rx="5" fill="#FFFFFF" stroke="#1B2A4A" stroke-width="1.25" filter="url(#sci-shadow-soft)" />
  <rect data-keep-fill="true" x="28" y="78" width="204" height="2.5" rx="1" fill="#1B2A4A" />
  <text x="40" y="99" font-size="11.2" font-weight="700" fill="#0F172A">角域振动阶次特征 X₁</text>
  <text x="40" y="114" font-size="9.4" fill="#475569">包络峭度 · 阶次边带能量</text>
  <line x1="40" y1="158" x2="146" y2="158" stroke="#94A3B8" stroke-width="0.75" />
  <rect data-keep-fill="true" x="44" y="144" width="9" height="14" rx="1" fill="#94A3B8" />
  <rect data-keep-fill="true" x="60" y="132" width="9" height="26" rx="1" fill="#0F6274" />
  <rect data-keep-fill="true" x="76" y="140" width="9" height="18" rx="1" fill="#94A3B8" />
  <rect data-keep-fill="true" x="92" y="124" width="9" height="34" rx="1" fill="#1B2A4A" />
  <rect data-keep-fill="true" x="108" y="142" width="9" height="16" rx="1" fill="#94A3B8" />
  <rect data-keep-fill="true" x="124" y="135" width="9" height="23" rx="1" fill="#0F6274" />
  <text x="222" y="150" text-anchor="end" font-size="9.5" font-weight="700" fill="#1B2A4A">18.4 dB</text>
  <text x="222" y="164" text-anchor="end" font-size="8.5" fill="#64748B">高信噪比</text>

  <!-- Feature X2 -->
  <rect x="28" y="196" width="204" height="104" rx="5" fill="#FFFFFF" stroke="#0F6274" stroke-width="1.25" filter="url(#sci-shadow-soft)" />
  <rect data-keep-fill="true" x="28" y="196" width="204" height="2.5" rx="1" fill="#0F6274" />
  <text x="40" y="217" font-size="11.2" font-weight="700" fill="#0F172A">声发射脉冲特征 X₂</text>
  <text x="40" y="232" font-size="9.4" fill="#475569">振铃计数 · 能量释放率</text>
  <line x1="40" y1="274" x2="148" y2="274" stroke="#94A3B8" stroke-width="0.75" />
  <path d="M 42 274 L 54 274 L 58 248 L 62 282 L 67 244 L 72 278 L 78 274 L 104 274 L 108 256 L 113 280 L 118 274 L 146 274" fill="none" stroke="#0F6274" stroke-width="1.35" />
  <text x="222" y="268" text-anchor="end" font-size="9.5" font-weight="700" fill="#0F6274">22.1 dB</text>
  <text x="222" y="282" text-anchor="end" font-size="8.5" fill="#64748B">主导通道</text>

  <!-- Feature X3 -->
  <rect x="28" y="314" width="204" height="104" rx="5" fill="#FFFFFF" stroke="#B84A27" stroke-width="1.25" stroke-dasharray="4 2.5" filter="url(#sci-shadow-soft)" />
  <rect data-keep-fill="true" x="28" y="314" width="204" height="2.5" rx="1" fill="#B84A27" />
  <text x="40" y="335" font-size="11.2" font-weight="700" fill="#0F172A">红外温升梯度特征 X₃</text>
  <text x="40" y="350" font-size="9.4" fill="#B84A27">瞬态温差扰动 · 触发降权</text>
  <line x1="40" y1="392" x2="148" y2="392" stroke="#94A3B8" stroke-width="0.75" />
  <path d="M 42 390 L 60 387 L 74 368 L 92 398 L 112 374 L 144 385" fill="none" stroke="#B84A27" stroke-width="1.35" stroke-dasharray="3 2" />
  <text x="222" y="386" text-anchor="end" font-size="9.5" font-weight="700" fill="#B84A27">4.2 dB !</text>
  <text x="222" y="400" text-anchor="end" font-size="8.5" fill="#B84A27">低于门限</text>

  <!-- Panel (b): SNR-Gated Cross-Modal Attention Fusion [30] -->
  <text x="268" y="66" font-size="11.5" font-weight="700" fill="#1B2A4A">(b) 信噪比感知多头注意力门控与融合</text>
  <rect data-subtle-band="true" x="268" y="78" width="310" height="340" rx="6" fill="#F8F9FB" stroke="#1B2A4A" stroke-width="1.35" />
  <circle data-numeral-badge="true" cx="566" cy="78" r="12.5" fill="#1B2A4A" stroke="#FFFFFF" stroke-width="1.8" />
  <text x="566" y="82" text-anchor="middle" font-size="10.5" font-weight="700" fill="#FFFFFF">30</text>
  <text x="284" y="101" font-size="10.2" font-weight="600" fill="#334155">αᵢ = Softmax( g(SNRᵢ, Q · Kᵢᵀ) )</text>

  <!-- Weight Bar 1 -->
  <rect x="284" y="114" width="132" height="60" rx="4.5" fill="#FFFFFF" stroke="#1B2A4A" stroke-width="1.1" />
  <text x="294" y="133" font-size="10.5" font-weight="700" fill="#0F172A">α₁ = 0.41</text>
  <text x="406" y="133" text-anchor="end" font-size="8.8" fill="#64748B">正常</text>
  <rect data-subtle-band="true" x="294" y="144" width="112" height="8" rx="2" fill="#E2E8F0" stroke="none" />
  <rect data-keep-fill="true" x="294" y="144" width="56" height="8" rx="2" fill="#1B2A4A" />
  <line x1="308" y1="141" x2="308" y2="155" stroke="#B84A27" stroke-width="0.9" stroke-dasharray="2 1.5" />

  <!-- Weight Bar 2 -->
  <rect x="284" y="218" width="132" height="60" rx="4.5" fill="#FFFFFF" stroke="#0F6274" stroke-width="1.1" />
  <text x="294" y="237" font-size="10.5" font-weight="700" fill="#0F172A">α₂ = 0.52</text>
  <text x="406" y="237" text-anchor="end" font-size="8.8" fill="#0F6274">主导</text>
  <rect data-subtle-band="true" x="294" y="248" width="112" height="8" rx="2" fill="#E2E8F0" stroke="none" />
  <rect data-keep-fill="true" x="294" y="248" width="76" height="8" rx="2" fill="#0F6274" />
  <line x1="308" y1="245" x2="308" y2="259" stroke="#B84A27" stroke-width="0.9" stroke-dasharray="2 1.5" />

  <!-- Weight Bar 3 -->
  <rect x="284" y="322" width="132" height="64" rx="4.5" fill="#FFFFFF" stroke="#B84A27" stroke-width="1.1" stroke-dasharray="3.5 2.5" />
  <text x="294" y="341" font-size="10.5" font-weight="700" fill="#B84A27">α₃ = 0.07 &lt; 0.1</text>
  <rect data-subtle-band="true" x="294" y="352" width="112" height="8" rx="2" fill="#E2E8F0" stroke="none" />
  <rect data-keep-fill="true" x="294" y="352" width="10" height="8" rx="2" fill="#B84A27" />
  <line x1="308" y1="349" x2="308" y2="363" stroke="#B84A27" stroke-width="0.9" stroke-dasharray="2 1.5" />
  <text x="294" y="376" font-size="8.4" fill="#B84A27">τ = 0.10 自动抑制线</text>

  <!-- Fused Health Tensor Block -->
  <rect x="444" y="154" width="120" height="186" rx="5" fill="#FFFFFF" stroke="#1B2A4A" stroke-width="1.35" filter="url(#sci-shadow-soft)" />
  <text x="504" y="178" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">加权融合张量</text>
  <text x="504" y="198" text-anchor="middle" font-size="10.5" font-weight="600" fill="#1B2A4A">H(t) = Σ αᵢ · Xᵢ</text>
  <text x="504" y="215" text-anchor="middle" font-size="9.2" fill="#64748B">Σ αᵢ = 1 · 10s 滑窗</text>
  <!-- Tensor Feature Slices -->
  <rect data-numeral-badge="true" x="466" y="232" width="76" height="14" rx="2" fill="#1B2A4A" />
  <text x="504" y="242" text-anchor="middle" font-size="8.5" font-weight="600" fill="#FFFFFF">0.41 · X₁</text>
  <rect data-numeral-badge="true" x="466" y="252" width="76" height="14" rx="2" fill="#0F6274" />
  <text x="504" y="262" text-anchor="middle" font-size="8.5" font-weight="600" fill="#FFFFFF">0.52 · X₂</text>
  <rect data-subtle-band="true" x="466" y="272" width="76" height="14" rx="2" fill="#FDF2EC" stroke="#B84A27" stroke-width="0.9" stroke-dasharray="3 2" />
  <text x="504" y="282" text-anchor="middle" font-size="8.5" font-weight="600" fill="#B84A27">0.07 · X₃</text>
  <line x1="458" y1="304" x2="550" y2="304" stroke="#E2E8F0" stroke-width="0.9" />
  <text x="504" y="324" text-anchor="middle" font-size="9.2" font-weight="600" fill="#334155">抗干扰健康指标</text>

  <!-- Panel (c): Dual-Layer LSTM Trajectory & 90% RUL Confidence Band [40] -->
  <text x="614" y="66" font-size="11.5" font-weight="700" fill="#1B2A4A">(c) 双层 LSTM 退化轨迹与 90% RUL 置信带</text>
  <rect x="614" y="78" width="318" height="340" rx="6" fill="#FFFFFF" stroke="#B84A27" stroke-width="1.35" filter="url(#sci-shadow-soft)" />
  <circle data-numeral-badge="true" cx="920" cy="78" r="12.5" fill="#B84A27" stroke="#FFFFFF" stroke-width="1.8" />
  <text x="920" y="82" text-anchor="middle" font-size="10.5" font-weight="700" fill="#FFFFFF">40</text>

  <!-- Publication Plot Gridlines -->
  <line x1="660" y1="154" x2="908" y2="154" stroke="#EEF2F6" stroke-width="0.85" />
  <line x1="660" y1="216" x2="908" y2="216" stroke="#EEF2F6" stroke-width="0.85" />
  <line x1="660" y1="278" x2="908" y2="278" stroke="#EEF2F6" stroke-width="0.85" />

  <!-- Axes & Ticks -->
  <line x1="660" y1="358" x2="912" y2="358" stroke="#334155" stroke-width="1.15" marker-end="url(#sci-arrow-solid)" />
  <line x1="660" y1="358" x2="660" y2="112" stroke="#334155" stroke-width="1.15" marker-end="url(#sci-arrow-solid)" />
  <text x="652" y="157" text-anchor="end" font-size="8.6" fill="#64748B">1.0</text>
  <text x="652" y="219" text-anchor="end" font-size="8.6" fill="#64748B">0.6</text>
  <text x="652" y="281" text-anchor="end" font-size="8.6" fill="#64748B">0.2</text>
  <text x="652" y="360" text-anchor="end" font-size="8.6" fill="#64748B">0.0</text>
  <text x="668" y="122" font-size="9.5" font-weight="600" fill="#334155">健康度 HI(t)</text>
  <text x="786" y="398" text-anchor="middle" font-size="9.2" font-weight="600" fill="#475569">运行时间 (天)</text>

  <!-- Mini Legend (Top Right inside Plot) -->
  <rect data-callout="true" x="786" y="102" width="128" height="58" rx="4" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="0.85" />
  <line x1="796" y1="116" x2="816" y2="116" stroke="#1B2A4A" stroke-width="2" />
  <text x="822" y="119" font-size="8.8" fill="#334155">历史观测 HI(t)</text>
  <line x1="796" y1="132" x2="816" y2="132" stroke="#0F6274" stroke-width="1.8" stroke-dasharray="4 2" />
  <text x="822" y="135" font-size="8.8" fill="#334155">LSTM 均值预测</text>
  <rect data-keep-fill="true" x="796" y="143" width="20" height="7" rx="1" fill="#0F6274" fill-opacity="0.28" />
  <text x="822" y="150" font-size="8.8" fill="#334155">90% 置信带</text>

  <!-- Failure Redline -->
  <line x1="660" y1="316" x2="906" y2="316" stroke="#B84A27" stroke-width="1.15" stroke-dasharray="5 3" />
  <text x="668" y="309" font-size="8.8" font-weight="700" fill="#B84A27">失效阈值 HI_crit</text>

  <!-- 90% CI Band + Observed & Predicted Curves -->
  <path data-curve-fill="true" d="M 766 218 Q 818 238 892 336 L 848 336 Q 804 260 766 218 Z" fill="url(#sci-grad-ci)" stroke="none" />
  <path d="M 664 162 Q 716 170 766 218" fill="none" stroke="#1B2A4A" stroke-width="2.2" />
  <path d="M 766 218 Q 818 248 870 326" fill="none" stroke="#0F6274" stroke-width="2" stroke-dasharray="5 2.5" />

  <!-- Current Time t0 & Lead-Time Callout -->
  <line x1="766" y1="168" x2="766" y2="358" stroke="#64748B" stroke-width="0.95" stroke-dasharray="3 2.5" />
  <line x1="864" y1="252" x2="864" y2="358" stroke="#B84A27" stroke-width="0.85" stroke-dasharray="2.5 2.5" />
  <circle cx="766" cy="218" r="3.8" fill="#1B2A4A" stroke="#FFFFFF" stroke-width="1.2" />
  <circle cx="864" cy="316" r="3.4" fill="#B84A27" stroke="#FFFFFF" stroke-width="1.2" />
  <text x="676" y="374" font-size="8.8" fill="#64748B">-30d</text>
  <text x="766" y="374" text-anchor="middle" font-size="9.2" font-weight="700" fill="#1B2A4A">当前 t₀</text>
  <text x="864" y="374" text-anchor="middle" font-size="9" font-weight="600" fill="#B84A27">+28d</text>

  <!-- Double-Headed Dimension Arrow for 28d Early Warning Lead Time -->
  <line x1="770" y1="192" x2="860" y2="192" stroke="#0F6274" stroke-width="1.15" marker-start="url(#sci-arrow-start-teal)" marker-end="url(#sci-arrow-teal)" />
  <rect data-callout="true" x="774" y="172" width="82" height="16" rx="3" fill="#FFFFFF" stroke="#0F6274" stroke-width="0.8" />
  <text x="815" y="183" text-anchor="middle" font-size="8.8" font-weight="700" fill="#0F6274">预警提前 28d</text>

  <!-- Clean Orthogonal Connectors Between Panels -->
  <path d="M 232 130 H 254 V 144 H 282" fill="none" stroke="#1B2A4A" stroke-width="1.35" marker-end="url(#sci-arrow-navy)" />
  <path d="M 232 248 H 282" fill="none" stroke="#0F6274" stroke-width="1.35" marker-end="url(#sci-arrow-teal)" />
  <path d="M 232 366 H 254 V 354 H 282" fill="none" stroke="#B84A27" stroke-width="1.3" stroke-dasharray="4 2.5" marker-end="url(#sci-arrow-amber)" />

  <path d="M 416 144 H 430 V 222 H 442" fill="none" stroke="#1B2A4A" stroke-width="1.3" marker-end="url(#sci-arrow-navy)" />
  <path d="M 416 248 H 442" fill="none" stroke="#0F6274" stroke-width="1.3" marker-end="url(#sci-arrow-teal)" />
  <path d="M 416 354 H 430 V 274 H 442" fill="none" stroke="#B84A27" stroke-width="1.25" stroke-dasharray="4 2.5" marker-end="url(#sci-arrow-amber)" />

  <path d="M 564 247 H 612" fill="none" stroke="#1B2A4A" stroke-width="1.5" marker-end="url(#sci-arrow-navy)" />

  <!-- Editorial Footnote -->
  <line x1="28" y1="444" x2="932" y2="444" stroke="#E2E8F0" stroke-width="0.8" />
  <text x="28" y="464" font-size="10" fill="#475569">注：当任一通道因外部敲击或环境温差导致 SNR &lt; 门限时，注意力门控将其权重自动衰减至 τ = 0.10 以下，确保健康度序列 H(t) 与 RUL 区间平稳连续。</text>
</svg>
\`\`\``,
    status: 'generated',
    versions: [],
    activeVersionIndex: 0,
    updatedAt: now - 25_000,
  };
  chapters.drawings.versions = [chapters.drawings.content];

  chapters.implementation = {
    content: `下面结合附图 1、图 2 及具体优选实施例，对本发明的技术方案作进一步详细说明。

### 实施例要点 1：硬件部署与多模态同步采集模块（10）实施
以某风电场 3.5MW 双馈风力发电机组高速轴齿轮箱为例，在高速轴输入端与输出端轴承座正交刚性安装量程 ±50g 的三轴 MEMS 振动传感器（采样率 25.6 kHz），在承受最大径向载荷的轴承外圈壳体耦合安装谐振频率 150 kHz 的宽带声发射传感器（频带 100 kHz～450 kHz，采样率 1 MHz，前置增益 40 dB），并在箱体侧视窗布设帧率 10 Hz、精度 ±0.3℃ 的 8×8 非接触式红外测温阵列。全部传感终端通过工业以太网交换机接入 IEEE 1588 PTPv2 主时钟源，使跨通道采样时钟抖动稳定控制在 500 纳秒以内（步骤 S101）。

### 实施例要点 2：工况感知自适应滤波单元（20）实施
单元部署于机舱工业边缘计算网关（ARM 八核处理器 + 6 TOPS NPU），通过 Modbus-TCP 接口以 50 Hz 周期轮询主控 PLC 实时主轴转速与发电机扭矩。当转速偏离额定值超过 ±5% 时，单元基于脉冲编码器键相信号执行每转 1024 点的等角度插值阶次重采样，将非平稳时域数据转化为角域平稳序列，并按实时转速段自动切换 3～5 层 Sym8 小波包分解深度与软阈值去噪系数，有效滤除齿轮啮合谐波与电磁杂波（步骤 S102）。

### 实施例要点 3：跨模态注意力特征融合引擎（30）实施
如图 2 所示，引擎按 10 秒滑动分析窗口分别提取振动角域阶次包络峭度、声发射振铃计数及能量释放率、红外区域温升斜率三组特征向量，并在线评估各通道局部信噪比。轻量化多头注意力层依据局部信噪比动态输出和为 1 的归一化权重；当某一通道受外部机械敲击或短期环境温差扰动导致信噪比低于预设门限时，其权重自动衰减至 0.1 以下，保障融合健康指标向量连续稳定（步骤 S103）。

### 实施例要点 4：退化趋势预测与分级决策模块（40）实施
模块将融合健康指标序列输入双层 LSTM 退化网络，结合同类轴承历史全寿命退化先验输出未来 90 天内 90% 置信度的剩余使用寿命（RUL）区间及对应故障部件（内圈、外圈、滚动体或保持架）。当预测 RUL ＞ 30 天时推送一级“状态观察”工单；当 7 天 ≤ RUL ≤ 30 天时生成二级“计划润滑/紧固检修”工单并同步备件库；当 RUL ＜ 7 天或温升斜率突破安全红线时，向风场 SCADA 系统下发三级“降载限功率或安全停机”控制指令（步骤 S104）。

需要说明的是，以上实施例仅用于说明本发明的技术方案而非对其保护范围的限制；本领域技术人员在本发明精神范围内所作的任何等效替换或改进，均应落入本发明的保护范围之内。`,
    status: 'generated',
    versions: [],
    activeVersionIndex: 0,
    updatedAt: now - 20_000,
  };
  chapters.implementation.versions = [chapters.implementation.content];

  const demoOutline = `## 1. 发明名称构思
- **首选名称**：一种基于自适应多模态传感融合的工业旋转机械预测性维护系统及方法
- **备选名称 1**：面向变工况旋转机械的跨模态注意力故障预警与寿命预测方法
- **备选名称 2**：工业旋转机械多模态同步监测及边缘智能维护决策系统

## 2. 背景技术与痛点根因拆解
- **最接近现有技术（2.1）**：单点压电振动加速度传感器静态阈值监测；固定周期离线人工点检与油液抽检。
- **核心技术缺陷与根因（2.2）**：
  1. 单振动模态对早期滚动体微裂纹及润滑劣化不敏感，高频应力波与微温升特征缺失，易被啮合谐波淹没；
  2. 变转速/变负载导致时域频谱涂抹，静态阈值误报率超过 20%；
  3. 缺乏多源信号微秒级同步与定量 RUL 预测能力，导致非计划停机成本高。

## 3. 发明内容蓝图
- **3.1 发明目的**：针对上述三项缺陷正向提出多物理场同步感知、角域去涂抹与 RUL 定量预测方案。
- **3.2 核心技术方案要点**：多模态同步采集模块（10）+ 工况感知自适应滤波单元（20）+ 跨模态注意力特征融合引擎（30）+ 退化趋势预测与分级决策模块（40）。
- **3.3 技术效果因果链**：预警提前量 4天→28天；误报率 21.4%→2.6%；非计划停机减少 62%。

## 4. 统一术语表与附图规划
| 标号 | 规范术语 | 简要职责 |
| --- | --- | --- |
| 10 | 多模态同步采集模块 | 同步采集三轴振动、宽带声发射与红外测温并执行 IEEE 1588 PTP 时钟对齐 |
| 20 | 工况感知自适应滤波单元 | 结合 PLC 实时转速与扭矩完成角域阶次重采样与自适应小波包降噪 |
| 30 | 跨模态注意力特征融合引擎 | 在线评估通道局部信噪比并动态分配归一化多模态融合权重 |
| 40 | 退化趋势预测与分级决策模块 | 输出未来 90 天 RUL 置信区间、定位故障部件并触发三级闭环维护策略 |
| S101 | 同步采集步骤 | 微秒级硬件同步采集多物理场监测数据 |
| S102 | 工况自适应滤波步骤 | 依据瞬时工况参数实施等角度阶次重采样与小波降噪 |
| S103 | 跨模态注意力融合步骤 | 按通道信噪比自适应加权输出融合健康指标向量 |
| S104 | 寿命预测与分级决策步骤 | 预测剩余寿命置信区间并联动 SCADA 下发分级工单 |

- **专利附图清单**：图 1 系统总体架构示意图；图 2 跨模态信噪比权重分配流程图。

## 5. 具体实施方式逐要点展开路线
1. 硬件部署与多模态同步采集模块（10）实施；
2. 工况感知自适应滤波单元（20）实施；
3. 跨模态注意力特征融合引擎（30）实施；
4. 退化趋势预测与分级决策模块（40）实施。`;

  return {
    id: 'demo_predictive_maintenance',
    name: '多模态工业旋转机械预测性维护底稿',
    createdAt: now - 120_000,
    updatedAt: now - 15_000,
    currentStep: 'drafting',
    activeChapterId: 'drawings',
    rawDisclosure: SAMPLE_RAW_DISCLOSURE,
    clarifyingQuestions: [
      {
        id: 'demo_cq_1',
        category: '触发条件与参数',
        question: '工况感知自适应滤波单元在什么转速波动条件下触发角域重采样？每转采样点数和滤波层数范围是多少？',
        answer: '主轴转速偏离额定转速超过 ±5% 时自动触发，按编码器键相脉冲执行每转 1024 点等角度插值，并按转速段切换 3～5 层 Sym8 小波包分解。',
      },
      {
        id: 'demo_cq_2',
        category: '抗干扰边界',
        question: '当某一传感通道受到瞬态敲击或环境温差干扰时，融合引擎如何防止误报？',
        answer: '在线计算各通道局部信噪比，低于预设门限时将该通道注意力权重自动衰减至 0.1 以下，由其余健康模态兜底输出。',
      },
      {
        id: 'demo_cq_3',
        category: '分级维护阈值',
        question: '剩余使用寿命（RUL）预测结果如何映射到具体的现场运维动作？',
        answer: 'RUL > 30 天推送一级状态观察工单；7 天 ≤ RUL ≤ 30 天生成二级计划检修工单；RUL < 7 天向 SCADA 下发三级降载或停机指令。',
      },
    ],
    idea: SAMPLE_IDEA,
    outline: demoOutline,
    outlineVersions: [demoOutline],
    activeOutlineVersionIndex: 0,
    outlineConfirmed: true,
    outlineUpdatedAt: now - 60_000,
    glossary: [
      {
        id: 'demo_g_1',
        numeral: '10',
        term: '多模态同步采集模块',
        role: '同步采集三轴振动、宽带声发射与红外测温并执行 IEEE 1588 PTP 时钟对齐',
      },
      {
        id: 'demo_g_2',
        numeral: '20',
        term: '工况感知自适应滤波单元',
        role: '结合 PLC 实时转速与扭矩完成角域阶次重采样与自适应小波包降噪',
      },
      {
        id: 'demo_g_3',
        numeral: '30',
        term: '跨模态注意力特征融合引擎',
        role: '在线评估通道局部信噪比并动态分配归一化多模态融合权重',
      },
      {
        id: 'demo_g_4',
        numeral: '40',
        term: '退化趋势预测与分级决策模块',
        role: '输出未来 90 天 RUL 置信区间、定位故障部件并触发三级闭环维护策略',
      },
      {
        id: 'demo_g_5',
        numeral: 'S101',
        term: '同步采集步骤',
        role: '微秒级硬件同步采集多物理场监测数据',
      },
      {
        id: 'demo_g_6',
        numeral: 'S102',
        term: '工况自适应滤波步骤',
        role: '依据瞬时工况参数实施等角度阶次重采样与小波降噪',
      },
      {
        id: 'demo_g_7',
        numeral: 'S103',
        term: '跨模态注意力融合步骤',
        role: '按通道信噪比自适应加权输出融合健康指标向量',
      },
      {
        id: 'demo_g_8',
        numeral: 'S104',
        term: '寿命预测与分级决策步骤',
        role: '预测剩余寿命置信区间并联动 SCADA 下发分级工单',
      },
    ],
    diagramChatHistory: [],
    chapters,
  };
}

export const DEMO_PROJECT_ID = 'demo_predictive_maintenance';
export const DEMO_DRAWINGS_REVISION = 'sci-svg-v2';

/**
 * Automatically upgrades stale cached copies of the built-in demo project in localStorage
 * (e.g. older sessions whose demo drawings still used legacy Mermaid or older SVG revisions)
 * without touching any user-created custom projects or user-edited custom drawings.
 */
export function upgradeStaleDemoProject(project: PatentProject): PatentProject {
  if (project.id !== DEMO_PROJECT_ID) return project;
  const drawings = project.chapters?.drawings;
  if (!drawings) return project;

  const content = drawings.content || '';
  const hasLatestDemoRev = content.includes(`data-demo-rev="${DEMO_DRAWINGS_REVISION}"`);
  if (hasLatestDemoRev) return project;

  const isStaleBuiltinDemo =
    drawings.status !== 'modified' &&
    (content.includes('```mermaid') ||
      content.includes('```patent-diagram') ||
      content.includes('基于自适应多模态传感融合的工业旋转机械预测性维护系统总体架构') ||
      !content.includes('```svg'));

  if (!isStaleBuiltinDemo) return project;

  const freshDemo = createDemoProject();
  return {
    ...project,
    name:
      project.name === '多模态工业旋转机械预测性维护专利'
        ? freshDemo.name
        : project.name,
    chapters: {
      ...project.chapters,
      drawings: {
        ...freshDemo.chapters.drawings,
        updatedAt: Date.now(),
      },
    },
    updatedAt: Date.now(),
  };
}

