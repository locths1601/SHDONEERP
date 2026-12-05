import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StudentProfileFormProvider, StudentIdentitySection } from '../components/StudentProfileForm';
import React from 'react';

describe('StudentIdentitySection create-mode avatar picker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows choosing, previewing, and clearing an avatar before saving a new student', () => {
    const qc = new QueryClient();
    const Wrapper: React.FC = () => {
      const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
      return (
        <QueryClientProvider client={qc}>
          <StudentProfileFormProvider
            defaultValues={{ firstName: 'An', lastName: 'Nguyễn Văn', legalEntityId: 'le-1' }}
            onSubmit={vi.fn()}
          >
            <StudentIdentitySection
              partyId={null}
              isEditing={false}
              pendingAvatarUrl={previewUrl}
              onPendingAvatarChange={(file) => setPreviewUrl(file ? 'blob:mock-avatar' : null)}
            />
          </StudentProfileFormProvider>
        </QueryClientProvider>
      );
    };

    const { container } = render(<Wrapper />);

    expect(screen.queryByText('Tải ảnh sau khi lưu hồ sơ')).toBeNull();
    expect(screen.getByRole('button', { name: /Chọn ảnh/i })).toBeTruthy();

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const pngFile = new File(['avatar-bytes'], 'avatar.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [pngFile] } });

    expect(screen.getByText('Đã chọn ảnh · tải khi lưu')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Xem ảnh/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Đổi ảnh/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Xóa/i }));
    expect(screen.getByRole('button', { name: /Chọn ảnh/i })).toBeTruthy();
    expect(screen.getByText('Chưa tải ảnh')).toBeTruthy();
  });
});
