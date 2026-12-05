# Shared Product Tour Framework

`common/onboarding` cung cấp hạ tầng tour dùng chung cho React 18. Module này không chứa nội dung nghiệp vụ, không tự chạy tour và không lưu tiến độ lên backend.

## Cài đặt

Mount `ProductTourProvider` bên trong `BrowserRouter` nếu cần cleanup khi route thay đổi:

```tsx
<ProductTourProvider tours={[myTour]}>
  <AppContent />
</ProductTourProvider>
```

Provider không render overlay khi không có tour đang active. Registry mặc định rỗng.

## Định nghĩa và kích hoạt

```tsx
import {
  ProductTourProvider,
  productTourRegistry,
  useProductTour,
  type ProductTourDefinition,
} from '@/components/common';

const myTour: ProductTourDefinition = {
  tourKey: 'example-tour',
  version: '1.0.0',
  title: 'Hướng dẫn sử dụng',
  steps: [
    {
      id: 'intro',
      title: 'Bắt đầu',
      description: 'Giới thiệu ngắn về mục tiêu của tour.',
      presentation: 'modal',
      media: { type: 'image', src: '/example.png', alt: 'Minh họa' },
    },
    {
      id: 'toolbar',
      title: 'Thanh công cụ',
      description: 'Giải thích thành phần đang được highlight.',
      targetSelector: '[data-tour="toolbar"]',
      presentation: 'spotlight',
      missingTarget: 'fallback',
    },
  ],
};

function TourTrigger() {
  const { startTour } = useProductTour();
  return <button onClick={() => startTour('example-tour')}>Mở hướng dẫn</button>;
}
```

`startTour` trả về `{ ok: false, error: 'not-found' }` nếu key chưa đăng ký và `{ ok: false, error: 'already-active' }` nếu tour khác đang chạy. `restartTour` chủ động thay tour đang chạy. `closeTour` dừng tour và trả focus về phần tử trước đó.

`presentation: 'modal'` dùng giữa màn hình. `spotlight` và `tooltip` yêu cầu `targetSelector`; nếu target không tồn tại, `missingTarget: 'skip'` bỏ qua step, còn mặc định `fallback` hiển thị modal để tour không treo.

Video được render muted và `playsInline`; renderer dừng media bằng cách unmount khi đổi bước hoặc đóng. Consumer không được dùng tour để tự thực hiện thao tác nghiệp vụ.

## Phạm vi cố ý giữ ngoài module

Không có FAB, auto-start, persistence, API/backend, permission code, route đăng ký, nội dung module nghiệp vụ hoặc thay đổi `OnboardingTour`/`ScopeTourModal` hiện hữu. Khi PO/BA yêu cầu tích hợp, consumer tự kiểm tra quyền bằng cơ chế hiện hành trước khi gọi `startTour`.
