import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, expect, it} from "vitest";

import useStickyHeader from "./useStickyHeader";

afterEach(cleanup);

function StickyHeader({height}: {height: number}) {
	const {isHeaderStuck, stickyHeaderRef, onScroll} =
		useStickyHeader<HTMLDivElement>({stuckHeaderHeight: 30});
	return (
		<div data-testid="area" data-stuck={isHeaderStuck} onScroll={onScroll}>
			<div
				ref={(node) => {
					if (node) {
						Object.defineProperty(node, "offsetHeight", {
							value: height,
							configurable: true,
						});
					}
					stickyHeaderRef.current = node;
				}}
			/>
		</div>
	);
}

it("uses the current header height after its content changes", () => {
	const {rerender} = render(<StickyHeader height={50} />);
	const area = screen.getByTestId("area");
	area.scrollTop = 40;

	fireEvent.scroll(area);
	expect(area.dataset.stuck).toBe("true");

	rerender(<StickyHeader height={100} />);
	fireEvent.scroll(area);
	expect(area.dataset.stuck).toBe("false");

	area.scrollTop = 80;
	fireEvent.scroll(area);
	expect(area.dataset.stuck).toBe("true");
});
