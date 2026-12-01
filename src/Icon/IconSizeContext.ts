import { createContext } from "react";
import { CoreComponentSizeType } from "../Core/Core.types";

export const IconSizeContext = createContext<CoreComponentSizeType | undefined>(undefined);
