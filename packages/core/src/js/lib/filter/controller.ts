import {BaseController} from "@/lib/base/controller";
import {
	addFilterFunction,
	getActiveFilterRegistry,
} from "@/lib/filter/selectors";
import type {FilterFunction, FilterRegistry} from "@/lib/filter/types";

export class FilterController extends BaseController {
	private readonly filterRegistry: FilterRegistry;

	constructor(
		controllerName: string,
		filterFunction: FilterFunction,
		filterRegistry?: FilterRegistry,
	) {
		super(controllerName);
		this.filterRegistry = filterRegistry ?? getActiveFilterRegistry();
		this.setFilterFunction(filterFunction, this.filterRegistry);
	}

	setFilterFunction(
		filterFunction: FilterFunction,
		filterRegistry?: FilterRegistry,
	) {
		addFilterFunction(
			this.getName(),
			filterFunction,
			filterRegistry ?? this.filterRegistry,
		);
	}
}
