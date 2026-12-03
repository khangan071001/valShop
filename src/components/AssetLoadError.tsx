import { ErrorState } from '@/components/ui/StateView';
import { useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';

/**
 * Chưa có dữ liệu skin (máy mới cài, chưa có mạng) và lần tải đã lỗi → báo lỗi + "Thử lại" thay vì quay mãi.
 * Trả về null khi không có lỗi để màn hình hiện trạng thái đang tải như bình thường.
 */
export function AssetLoadError() {
  const t = useT();
  const assets = useAssetIndex();
  if (assets.data || !assets.isError) return null;
  return <ErrorState message={t('Không tải được dữ liệu. Kiểm tra kết nối mạng.')} onRetry={() => void assets.refetch()} />;
}

/** true khi chưa có dữ liệu skin và lần tải đã lỗi. */
export function useAssetLoadFailed(): boolean {
  const assets = useAssetIndex();
  return !assets.data && assets.isError;
}
