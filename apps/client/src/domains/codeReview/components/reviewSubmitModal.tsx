import { Button, Modal } from "@kokomen/ui";
import { JSX } from "react";

/**
 * 제출한 뒤에는 코멘트와 총평을 고칠 수 없어서, 제출 전에 한 번 더 확인한다.
 * 열린 입력창에 추가하지 않은 본문이 있으면 그 본문은 제출되지 않으므로, 제출하지 못하게 하고 입력창으로 돌려보낸다.
 */
export function ReviewSubmitModal({
  isOpen,
  commentCount,
  hasUnsavedComment,
  onClose,
  onConfirm
}: {
  isOpen: boolean;
  commentCount: number;
  hasUnsavedComment: boolean;
  onClose: () => void;
  onConfirm: () => void;
}): JSX.Element {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        hasUnsavedComment ? "작성 중인 코멘트가 있어요" : "리뷰를 제출할까요?"
      }
      size="md"
      escToClose
      backdropClose
    >
      {hasUnsavedComment ? (
        <>
          <p className="mb-6 text-base text-text-primary">
            입력창에 쓴 코멘트는 아직 추가되지 않아서 제출되지 않아요.
            입력창으로 돌아가 코멘트를 추가하거나 취소한 뒤에 제출해 주세요.
          </p>
          <Button
            type="button"
            variant="primary"
            size="large"
            onClick={onClose}
            className="w-full"
          >
            입력창으로 돌아가기
          </Button>
        </>
      ) : (
        <>
          <p className="mb-6 text-base text-text-primary">
            코멘트 {commentCount}개와 총평을 제출해요. 제출한 뒤에는 코멘트와
            총평을 고칠 수 없어요.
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
        </>
      )}
    </Modal>
  );
}
