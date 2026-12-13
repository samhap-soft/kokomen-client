import type {
  CodeReviewDifficulty,
  CodeReviewProblem,
  CommentVerdict,
  CorePoint,
  LineRange
} from "@kokomen/types";

/**
 * 코드 리뷰 면접 목 데이터이다. 백엔드가 운영자 등록 데이터(문제 · 핵심 포인트)를
 * 주기 전까지 화면을 확인하는 데만 쓴다. 문제는 "코드 리뷰 예시 문제 - 주문 생성 API" 기획 문서와 같다.
 */

/** 핵심 포인트가 아닌 줄의 기대 판정이다. 코멘트가 이 범위와 가장 비슷하면 이 판정을 받는다 */
export type LineVerdict = {
  line_range: LineRange;
  verdict: Exclude<CommentVerdict, "MATCHED">;
  /** 리포트에서 사용자에게 보이는 이유이다 */
  reason: string;
};

export type CodeReviewProblemData = {
  difficulty: CodeReviewDifficulty;
  /** 지원자에게 보이는 부분이다 */
  problem: CodeReviewProblem;
  /** 면접이 끝나기 전에는 응답에 넣지 않는다. 목 판정에서는 line_range 가 있는 항목만 쓴다 */
  core_points: CorePoint[];
  difficulty_comment: string;
  line_verdicts: LineVerdict[];
  /** 꼬리질문 목록이다. 실제 서버는 놓친 핵심 포인트를 우선으로 만들지만, 목은 이 순서로 고정한다 */
  follow_up_questions: string[];
};

// 줄 번호는 이 문자열을 "\n" 으로 나눈 순서다. 줄 수(63)와 들여쓰기를 바꾸지 않는다.
const ORDER_SERVICE_CODE: string = `package com.kokomen.order;

import java.util.ArrayList;
import java.util.List;

import org.springframework.stereotype.Service;

@Service
public class OrderService {

    private final ProductRepository productRepository;
    private final OrderRepository orderRepository;
    private final CouponRepository couponRepository;

    public OrderService(ProductRepository productRepository,
                        OrderRepository orderRepository,
                        CouponRepository couponRepository) {
        this.productRepository = productRepository;
        this.orderRepository = orderRepository;
        this.couponRepository = couponRepository;
    }

    public Order createOrder(Long memberId, List<OrderItemRequest> items, Long couponId) {
        List<OrderItem> orderItems = new ArrayList<>();
        int totalPrice = 0;

        for (OrderItemRequest item : items) {
            Product product = productRepository.findById(item.getProductId()).get();

            if (product.getStock() < item.getQuantity()) {
                throw new IllegalStateException("재고가 부족합니다.");
            }
            product.setStock(product.getStock() - item.getQuantity());
            productRepository.save(product);

            totalPrice += product.getPrice() * item.getQuantity();
            orderItems.add(new OrderItem(product.getId(), item.getQuantity(), product.getPrice()));
        }

        if (couponId != null) {
            Coupon coupon = couponRepository.findById(couponId).orElse(null);
            if (coupon != null) {
                totalPrice -= coupon.getDiscountAmount();
                coupon.setUsed(true);
                couponRepository.save(coupon);
            }
        }

        if (totalPrice >= 50000) {
            totalPrice -= 0;
        } else {
            totalPrice += 3000;
        }

        Order order = new Order(memberId, orderItems, totalPrice);
        try {
            return orderRepository.save(order);
        } catch (Exception e) {
            e.printStackTrace();
            return null;
        }
    }
}`;

const lines = (start_line: number, end_line: number = start_line): LineRange => ({
  start_line,
  end_line
});

export const CODE_REVIEW_PROBLEM: CodeReviewProblemData = {
  difficulty: "BASIC",
  problem: {
    title: "주문 생성 API 추가",
    description: `회원이 여러 상품을 한 번에 주문하는 기능을 추가했습니다.

요구사항
- 상품별 수량은 1개 이상이어야 합니다.
- 없는 상품을 주문하면 "상품을 찾을 수 없습니다."라는 안내를 보여 줍니다.
- 재고보다 많이 주문할 수 없습니다.
- 쿠폰은 주문한 회원이 가진 것이어야 하고, 한 번만 쓸 수 있습니다.
- 쿠폰을 적용해도 결제 금액은 0원보다 작아지지 않습니다.
- 쿠폰을 적용하기 전 상품 금액이 50,000원 이상이면 배송비가 무료이고, 그렇지 않으면 배송비 3,000원을 더합니다.
- 주문 저장 중 문제가 생기면 재고와 쿠폰은 주문 전 상태로 돌아가야 합니다.`,
    file_name: "OrderService.java",
    language: "JAVA",
    code: ORDER_SERVICE_CODE
  },
  core_points: [
    {
      id: 1,
      kind: "BUG",
      line_range: lines(23),
      description: "트랜잭션이 없어 실패 시 재고와 쿠폰이 되돌아가지 않음"
    },
    {
      id: 2,
      kind: "BUG",
      line_range: lines(30, 34),
      description: "재고 검사와 차감 사이의 동시성 문제로 초과 판매"
    },
    {
      id: 3,
      kind: "BUG",
      line_range: lines(41, 45),
      description: "쿠폰 소유자와 사용 여부를 확인하지 않음"
    }
  ],
  difficulty_comment:
    "BASIC 기준으로는 트랜잭션과 쿠폰 검증처럼 요구사항과 코드를 비교해서 찾을 수 있는 버그를 찾기를 기대합니다. 동시성 문제는 놓치기 쉬우므로 꼬리질문으로 다시 확인합니다.",
  line_verdicts: [
    {
      line_range: lines(28),
      verdict: "VALID_EXTRA",
      reason:
        "없는 상품이면 get() 에서 NoSuchElementException 이 나서 500 오류가 되고, 요구사항의 안내 문구를 보여 주지 못해요."
    },
    {
      line_range: lines(30, 33),
      verdict: "VALID_EXTRA",
      reason:
        "수량이 1 이상인지 검사하지 않아요. 음수를 넣으면 재고가 늘고 결제 금액이 줄어들어요."
    },
    {
      line_range: lines(41),
      verdict: "VALID_EXTRA",
      reason: "없는 쿠폰 ID 를 보내도 오류 없이 넘어가요."
    },
    {
      line_range: lines(43),
      verdict: "VALID_EXTRA",
      reason:
        "할인 금액이 주문 금액보다 크면 결제 금액이 음수가 되어 요구사항을 어겨요."
    },
    {
      line_range: lines(49),
      verdict: "VALID_EXTRA",
      reason:
        "배송비를 쿠폰 할인 후 금액으로 판단해요. 요구사항은 할인 전 상품 금액 기준이에요."
    },
    {
      line_range: lines(56, 61),
      verdict: "VALID_EXTRA",
      reason:
        "저장 실패를 catch 로 삼키고 null 을 돌려줘서 호출한 쪽이 실패를 알 수 없고, 트랜잭션을 붙여도 롤백되지 않아요."
    },
    {
      line_range: lines(27, 28),
      verdict: "VALID_EXTRA",
      reason:
        "상품마다 findById 를 따로 호출해서 N+1 쿼리가 생겨요. findAllById 로 한 번에 조회하는 편이 좋아요."
    },
    {
      line_range: lines(25),
      verdict: "VALID_EXTRA",
      reason: "금액을 int 로 계산해서 큰 주문에서 overflow 가 날 수 있어요."
    },
    {
      line_range: lines(36),
      verdict: "VALID_EXTRA",
      reason: "금액을 int 로 계산해서 큰 주문에서 overflow 가 날 수 있어요."
    },
    {
      line_range: lines(49, 53),
      verdict: "MINOR",
      reason:
        "맞는 지적이지만 동작에는 영향이 없는 정리 수준이에요. 50000 과 3000 은 상수로 빼고, totalPrice -= 0 은 지워도 돼요."
    },
    {
      line_range: lines(24),
      verdict: "MINOR",
      reason: "변수 이름 취향에 가까운 지적이에요."
    },
    {
      line_range: lines(31),
      verdict: "MINOR",
      reason: "예외 종류를 고르는 취향 차이에 가깝고 동작은 같아요."
    },
    {
      line_range: lines(37),
      verdict: "INVALID",
      reason:
        "주문 시점의 가격을 OrderItem 에 남기는 것은 일반적인 설계라서 문제가 아니에요."
    }
  ],
  follow_up_questions: [
    "같은 상품을 두 사람이 동시에 마지막 1개를 주문하면 어떻게 되나요?",
    "쿠폰을 적용하는 부분에서, 이 요청을 보낸 회원과 쿠폰 사이의 관계는 어떻게 확인되고 있나요?",
    "23줄에 트랜잭션을 붙이면 저장에 실패했을 때 재고가 정말 되돌아갈까요? 메서드 끝부분까지 같이 봐 주세요."
  ]
};
