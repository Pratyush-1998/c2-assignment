import dashboardJson from "../mocks/dashboard.json";
import type { DashboardSummary } from "../types/dashboard";
import { getDocuments } from "./documentService";
import { mockRequest } from "./mockApi";

type DashboardMockData = Omit<DashboardSummary, "totalDocuments">;

export async function getDashboardSummary(): Promise<DashboardSummary> {
  // Derive the total from the documents list so the numbers always agree.
  const documents = await getDocuments(0);
  const data = dashboardJson as DashboardMockData;

  return mockRequest({ ...data, totalDocuments: documents.length });
}
