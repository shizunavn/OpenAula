import { rolldown } from 'rolldown';

export async function bundleWitmod(name) {
  const build = await rolldown({input: 'src/protocol/witmod/' + name + '.ts'});
  try {
    const {output} = await build.generate({format:'esm', codeSplitting:false});
    return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
  } finally {
    await build.close();
  }
}
