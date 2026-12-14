/**
 * 줄 번호는 1부터 세고, 서버가 저장한 code.split("\n") 의 순서와 같다.
 * 코멘트 위치가 서버와 어긋나지 않도록 코드 뷰어와 목 검증이 이 함수만 쓴다.
 */
export const splitCodeLines = (code: string): string[] => code.split("\n");
