import { Database, ShieldCheck, User, UserRound } from 'lucide-react';
import BottomSheet from './BottomSheet';
import HorizontalAccordion from '../ui/HorizontalAccordion';
import type { SettingsModule } from './profileTypes';

type ProfileSettingsSheetProps = {
  open: boolean;
  onClose: () => void;
  loggedIn: boolean;
  onOpenModule?: (module: SettingsModule) => void;
};

const MODULES: Array<{
  key: SettingsModule;
  title: string;
  desc: string;
  Icon: typeof User;
}> = [
  { key: 'profile', title: '身体档案', desc: '性别、年龄、身高、体重与训练目标', Icon: UserRound },
  { key: 'account', title: '账号与安全', desc: '登录方式、订阅与当前设备', Icon: User },
  { key: 'data', title: '数据与备份', desc: '导出、导入与 Pro 云端整份备份', Icon: Database },
  { key: 'safety', title: '安全边界', desc: '这个应用不做什么', Icon: ShieldCheck },
];

export default function ProfileSettingsSheet({
  open,
  onClose,
  loggedIn,
  onOpenModule,
}: ProfileSettingsSheetProps) {
  const openModule = (module: SettingsModule) => {
    onClose();
    onOpenModule?.(module);
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="设置" subtitle="档案、账号与数据">
      <section className="mt-5 rounded-2xl border border-[#EAE2D4] bg-[#F7F2E8]/80 p-4">
        <p className="text-[11px] font-medium leading-relaxed text-[#5F584B]">
          身体档案和训练记录默认只保存在这台设备。
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-[#6F675A]">
          {loggedIn
            ? '登录后可在「数据与备份」把整份数据传到云端，Pro 才能上传和拉回。'
            : '登录后可开通 Pro，把自己的整份数据备份到账号里。'}
        </p>
      </section>

      {onOpenModule && (
        <section className="mt-6" aria-labelledby="more-section-title">
          <h3
            id="more-section-title"
            className="mb-2 px-1 text-[11px] font-bold tracking-wide text-[#6F675A]"
          >
            更多设置
          </h3>

          <HorizontalAccordion
            ariaLabel="更多设置"
            items={MODULES.map(({ key, title, desc, Icon }) => ({
              key,
              label: title,
              content: (
                <div className="pt-1">
                  <div className="flex items-start gap-3 rounded-xl bg-[#F7F2E8]/80 p-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F1EADD] text-[#6F675A]">
                      <Icon size={17} strokeWidth={1.8} />
                    </span>
                    <div className="min-w-0">
                      <b className="block text-[13px] font-bold text-[#171512]">{title}</b>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[#6F675A]">{desc}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openModule(key)}
                    className="mt-2 flex h-11 w-full items-center justify-center rounded-xl bg-[#171512] text-xs font-bold text-[#F7F2E8] transition-all hover:bg-[#241F18] active:scale-[0.99]"
                  >
                    打开{title} →
                  </button>
                </div>
              ),
            }))}
          />
        </section>
      )}

      <p className="mt-5 px-2 text-center text-[11px] leading-relaxed text-[#6F675A]">
        大模型 Key 与密码不会进入训练记录
        <br />
        云端只存你主动上传的那一份
      </p>
    </BottomSheet>
  );
}
