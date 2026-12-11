import { DEMO_INCIDENTS } from "@/data/demoData";
import type { Incident, IncidentStatus } from "@/types/veylance";

class IncidentService {
  private incidents: Incident[] = DEMO_INCIDENTS.map((i) => ({ ...i }));

  listIncidents(): Incident[] {
    return this.incidents;
  }

  addIncident(incident: Incident): Incident[] {
    this.incidents = [incident, ...this.incidents];
    return this.incidents;
  }

  updateIncidentStatus(id: string, status: IncidentStatus): Incident[] {
    this.incidents = this.incidents.map((inc) =>
      inc.id === id ? { ...inc, status } : inc
    );
    return this.incidents;
  }

  updateIncidentNotes(id: string, analystNotes: string): Incident[] {
    this.incidents = this.incidents.map((inc) =>
      inc.id === id ? { ...inc, analystNotes } : inc
    );
    return this.incidents;
  }
}

export const incidentService = new IncidentService();

