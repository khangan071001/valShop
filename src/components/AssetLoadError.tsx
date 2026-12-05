import { ErrorState } from '@/components/ui/StateView';
import { useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';

/**
 * No skin data yet (fresh install, offline) and the download failed → show the error + "Retry" instead of spinning forever.
 * Returns null when there's no error so the screen shows its normal loading state.
 */
export function AssetLoadError() {
  const t = useT();
  const assets = useAssetIndex();
  if (assets.data || !assets.isError) return null;
  return <ErrorState message={t('Không tải được dữ liệu. Kiểm tra kết nối mạng.')} onRetry={() => void assets.refetch()} />;
}

/** true when there's no skin data yet and the download failed. */
export function useAssetLoadFailed(): boolean {
  const assets = useAssetIndex();
  return !assets.data && assets.isError;
}
