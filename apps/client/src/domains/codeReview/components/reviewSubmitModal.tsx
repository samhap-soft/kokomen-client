import { Button, Modal } from "@kokomen/ui";
import { JSX } from "react";

/** 제출한 뒤에는 코멘트와 총평을 고칠 수 없어서, 제출 전에 한 번 더 확인한다 */
export function ReviewSubmitModal({
  isOpen,
  commentCount,
  onClose,
  onConfirm
}: {
  isOpen: boolean;
  commentCount: number;
  onClose: () => void;
  onConfirm: () => void;
}): JSX.Element {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="리뷰를 제출할까요?"
      size="md"
      escToClose
      backdropClose
    >
      <p className="mb-6 text-base text-text-primary">
        코멘트 {commentCount}개와 총평을 제출해요. 제출한 뒤에는 코멘트와 총평을
        고칠 수 없어요.
      </p>
      <div className="flex gap-3">
        <Button
          type="button"
          variant="secondary"
          size="large"
          onClick={onClose}
          className="w-full"
        >
          더 쓰기
        </Button>
        <Button
          type="button"
          variant="primary"
          size="large"
          onClick={onConfirm}
          className="w-full"
        >
          제출하기
        </Button>
      </div>
    </Modal>
  );
}
