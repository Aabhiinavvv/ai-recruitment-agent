import React from 'react';
import { HiringWorkflowTab } from '../components/HiringWorkflowTab';

export type PipelinePageProps = React.ComponentProps<typeof HiringWorkflowTab>;

export const PipelinePage: React.FC<PipelinePageProps> = (props) => {
  return <HiringWorkflowTab {...props} />;
};
