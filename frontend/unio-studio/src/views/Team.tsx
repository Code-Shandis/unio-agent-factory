import { useState } from "react";
import { Button, Card, Empty, Field, Page, ask } from "../components/ui";
import { removeNode } from "../graph";
import { useProject } from "../project";
import type { Member, Step } from "../spec";
import { Diagnostics, SaveBar } from "./shared";

const toggle = (list: string[] = [], value: string, on: boolean) => (on ? [...new Set([...list, value])] : list.filter((v) => v !== value));

/** The team behind a supervisor: who does what, who may ask whom, and the order of work. */
export function Team({ projectId }: { projectId: string }) {
  const project = useProject(projectId);
  const { spec, setSpec } = project;
  const [selected, setSelected] = useState<string | null>(null);
  if (!spec) return <Page title="Multi-agent studio"><Diagnostics project={project} /></Page>;
  const member = spec.team.find((m) => m.name === selected) ?? spec.team[0];
  const steps = spec.workflow?.steps ?? [];
  const { identity } = spec;

  const addMember = async () => {
    const answer = await ask({ title: "New specialist", confirm: "Add", fields: [{ name: "name", label: "Name (lowercase-with-hyphens)" }, { name: "description", label: "When should the supervisor delegate to it?" }] });
    if (!answer) return;
    setSpec((s) => { s.team.push({ name: answer.name.trim(), description: answer.description, instructions: `You are ${answer.name.trim()}.`, tools: [], delegatesTo: [] }); });
    setSelected(answer.name.trim());
  };
  const change = (name: string, apply: (m: Member) => void) => setSpec((s) => apply(s.team.find((m) => m.name === name)!));
  const changeStep = (id: string, apply: (step: Step) => void) => setSpec((s) => apply(s.workflow!.steps.find((x) => x.id === id)!));
  const addStep = () => setSpec((s) => {
    const flow = (s.workflow ??= { steps: [] });
    let n = flow.steps.length + 1;
    while (flow.steps.some((x) => x.id === `step-${n}`)) n++;
    const last = flow.steps.at(-1);
    flow.steps.push({ id: `step-${n}`, agent: s.team[0].name, dependsOn: last ? [last.id] : [] });
  });

  return (
    <Page title="Multi-agent studio" hint={`${identity.name} supervises the team below. A workflow, when defined, fixes the order of work.`}
      actions={<><Button onClick={addMember}>Add specialist</Button><SaveBar project={project} /></>}>
      <Diagnostics project={project} />
      {!spec.team.length && <Card><Empty>This is a single agent. Add a specialist to make it a team.</Empty></Card>}
      {member && (
        <div className="grid gap-4" style={{ gridTemplateColumns: "240px minmax(0,1fr)" }}>
          <Card title="Specialists">
            {spec.team.map((m) => (
              <button key={m.name} onClick={() => setSelected(m.name)}
                className={`block w-full cursor-pointer rounded-md px-2 py-1.5 text-left ${m.name === member.name ? "bg-accent-soft" : "hover:bg-raised"}`}>
                <span className="block font-medium">{m.name}</span><span className="muted block truncate">{m.description}</span>
              </button>
            ))}
          </Card>
          <Card title={member.name} actions={<Button size="sm" variant="danger" onClick={() => setSpec((s) => removeNode(s, `agent:${member.name}`))}>Remove</Button>}>
            <Field label="When to delegate"><input className="field" value={member.description} onChange={(e) => change(member.name, (m) => { m.description = e.target.value; })} /></Field>
            <Field label="Instructions"><textarea className="field" rows={6} value={member.instructions} onChange={(e) => change(member.name, (m) => { m.instructions = e.target.value; })} /></Field>
            <div className="grid grid-cols-2 gap-4">
              <fieldset><legend className="muted mb-1">Tools it may use</legend>
                {!spec.tools.length && <Empty>The agent has no tools.</Empty>}
                {spec.tools.map((t) => <label key={t.name} className="block"><input type="checkbox" checked={member.tools?.includes(t.name) ?? false} onChange={(e) => change(member.name, (m) => { m.tools = toggle(m.tools, t.name, e.target.checked); })} /> {t.name}</label>)}
              </fieldset>
              <fieldset><legend className="muted mb-1">May delegate to</legend>
                {spec.team.length < 2 && <Empty>No other specialists.</Empty>}
                {spec.team.filter((m) => m.name !== member.name).map((o) => <label key={o.name} className="block"><input type="checkbox" checked={member.delegatesTo?.includes(o.name) ?? false} onChange={(e) => change(member.name, (m) => { m.delegatesTo = toggle(m.delegatesTo, o.name, e.target.checked); })} /> {o.name}</label>)}
              </fieldset>
            </div>
          </Card>
        </div>
      )}
      {!!spec.team.length && (
        <Card title="Workflow" actions={<Button size="sm" onClick={addStep}>Add step</Button>}>
          {!steps.length && <Empty>No fixed workflow: the supervisor decides when to delegate.</Empty>}
          {!!steps.length && <table className="table">
            <thead><tr><th>Step</th><th>Agent</th><th>Runs after</th><th>Only if output contains</th><th>Approval</th><th /></tr></thead>
            <tbody>{steps.map((step) => (
              <tr key={step.id}>
                <td className="font-medium">{step.id}</td>
                <td><select className="field !w-36" aria-label={`Agent for ${step.id}`} value={step.agent} onChange={(e) => changeStep(step.id, (x) => { x.agent = e.target.value; })}>{spec.team.map((m) => <option key={m.name}>{m.name}</option>)}</select></td>
                <td>{steps.filter((o) => o.id !== step.id).map((o) => <label key={o.id} className="mr-2 whitespace-nowrap"><input type="checkbox" checked={step.dependsOn?.includes(o.id) ?? false}
                  onChange={(e) => changeStep(step.id, (x) => { x.dependsOn = toggle(x.dependsOn, o.id, e.target.checked); if (!e.target.checked && x.when?.step === o.id) delete x.when; })} /> {o.id}</label>)}</td>
                <td>{step.dependsOn?.length ? <input className="field !w-40" aria-label={`Condition for ${step.id}`} value={step.when?.contains ?? ""}
                  onChange={(e) => changeStep(step.id, (x) => { if (e.target.value) x.when = { step: x.dependsOn!.at(-1)!, contains: e.target.value }; else delete x.when; })} /> : <span className="muted">always</span>}</td>
                <td><input type="checkbox" aria-label={`Approval before ${step.id}`} checked={step.requiresApproval ?? false} onChange={(e) => changeStep(step.id, (x) => { x.requiresApproval = e.target.checked; })} /></td>
                <td className="text-right"><Button size="sm" onClick={() => setSpec((s) => removeNode(s, `step:${step.id}`))}>Remove</Button></td>
              </tr>
            ))}</tbody>
          </table>}
        </Card>
      )}
    </Page>
  );
}
